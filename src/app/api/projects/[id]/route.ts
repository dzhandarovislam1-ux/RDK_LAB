import { randomBytes } from "node:crypto";
import { log } from "@/lib/activity";
import { exclusive } from "@/lib/ai/build";
import { api, body, Oops, str } from "@/lib/api";
import { publish } from "@/lib/bus";
import { run as sql } from "@/lib/db";
import { commits, createRepo, openPull, pull } from "@/lib/github";
import { projectById } from "@/lib/queries";
import * as ws from "@/lib/workspace";

type P = { id: string };
const find = (id: string) => { const p = projectById(id); if (!p) throw new Oops("Проект не найден", 404); return p; };

export const GET = api<P>(async ({ req, params }) => {
  const p = find(params.id), q = new URL(req.url).searchParams;
  const file = q.get("file");
  if (file) return { text: await ws.readText(p.id, file) };
  if (q.has("commits")) return { commits: p.repo ? await commits(p.repo) : [] };
  return { project: p, files: await ws.listFiles(p.id), versions: await ws.versions(p.id) };
});

export const PATCH = api<P>(async ({ req, params }) => {
  const p = find(params.id), b = await body(req);
  if (b.status === "archived" || b.status === "active") sql("UPDATE projects SET status=?, updated_at=? WHERE id=?", b.status, Date.now(), p.id);
  else {
    const live = str(b.liveUrl, "Адрес сайта", 300, 0);
    if (live && !/^https?:\/\//i.test(live)) throw new Oops("Адрес сайта должен начинаться с https://");
    sql("UPDATE projects SET name=?, client=?, description=?, live_url=?, updated_at=? WHERE id=?",
      str(b.name, "Название", 80), str(b.client, "Клиент", 80, 0), str(b.description, "Описание", 2000, 0), live || null, Date.now(), p.id);
  }
  publish({ t: "refresh" });
});

export const POST = api<P>(async ({ req, params, user }) => {
  const p = find(params.id), b = await body(req);
  const done = (text: string) => { log({ actor: "user", userId: user.id, kind: "git", text, projectId: p.id }); publish({ t: "refresh" }); };
  switch (b.action) {
    case "restore": {
      const sha = str(b.sha, "Версия", 40);
      await exclusive(p.id, () => ws.restore(p.id, sha));
      return done(`возвращает прежнюю версию «${p.name}»`);
    }
    case "create-repo": {
      const repo = await exclusive(p.id, () => createRepo(p.id, str(b.name, "Название репозитория", 90)));
      done(`создаёт репозиторий ${repo}`);
      return { repo };
    }
    case "pull-request": {
      const title = str(b.title, "Название", 120);
      const url = await exclusive(p.id, () => openPull(p.id, title, "Изменения подготовлены в панели RDK LAB. Проверьте перед слиянием."));
      sql("UPDATE runs SET pr_url=? WHERE id=(SELECT id FROM runs WHERE project_id=? AND status='done' ORDER BY started_at DESC LIMIT 1)", url, p.id);
      done(`открывает pull request по «${p.name}»`);
      return { url };
    }
    case "sync": await exclusive(p.id, () => pull(p.id)); return done(`обновляет «${p.name}» из GitHub`);
    case "new-link": sql("UPDATE projects SET preview_token=? WHERE id=?", randomBytes(16).toString("hex"), p.id); publish({ t: "refresh" }); return;
    default: throw new Oops("Неизвестное действие", 404);
  }
});
