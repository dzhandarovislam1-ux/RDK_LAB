import { log } from "@/lib/activity";
import { api, body, optId, str } from "@/lib/api";
import { publish } from "@/lib/bus";
import { insert, newId } from "@/lib/db";

export const POST = api(async ({ req, user }) => {
  const b = await body(req), id = newId(), title = str(b.title, "Задача", 300), projectId = optId(b.projectId);
  insert("tasks", { id, title, project_id: projectId, assignee_id: optId(b.assigneeId), created_by: user.id, created_at: Date.now() });
  log({ actor: "user", userId: user.id, kind: "task", text: `ставит задачу: ${title}`, projectId });
  publish({ t: "refresh" });
  return { id };
});
