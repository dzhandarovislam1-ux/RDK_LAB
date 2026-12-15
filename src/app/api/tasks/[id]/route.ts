import { log } from "@/lib/activity";
import { api, body, Oops, optId } from "@/lib/api";
import { publish } from "@/lib/bus";
import { one, run } from "@/lib/db";

type P = { id: string };
const find = (id: string) => {
  const t = one<{ id: string; title: string; status: string; ai: number; project_id: string | null }>("SELECT * FROM tasks WHERE id=?", id);
  if (!t) throw new Oops("Задача не найдена", 404);
  if (t.ai && t.status === "doing") throw new Oops("Эту задачу сейчас делает Claude. Сначала остановите его в Студии.", 409);
  return t;
};
export const PATCH = api<P>(async ({ req, params, user }) => {
  const t = find(params.id), b = await body(req);
  if (b.status === "todo" || b.status === "doing" || b.status === "done") {
    run("UPDATE tasks SET status=?, ai=CASE WHEN ?='done' THEN ai ELSE 0 END, done_at=? WHERE id=?", b.status, b.status, b.status === "done" ? Date.now() : null, t.id);
    if (b.status === "done") log({ actor: "user", userId: user.id, kind: "task", text: `закрывает задачу: ${t.title}`, projectId: t.project_id });
  }
  if ("assigneeId" in b) run("UPDATE tasks SET assignee_id=?, ai=0 WHERE id=?", optId(b.assigneeId), t.id);
  publish({ t: "refresh" });
});
export const DELETE = api<P>(({ params }) => { run("DELETE FROM tasks WHERE id=?", find(params.id).id); publish({ t: "refresh" }); });
