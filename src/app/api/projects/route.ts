import { rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { log } from "@/lib/activity";
import { api, body, str } from "@/lib/api";
import { publish } from "@/lib/bus";
import { insert, newId } from "@/lib/db";
import { importRepo, repoInfo } from "@/lib/github";
import { projectById } from "@/lib/queries";
import * as ws from "@/lib/workspace";

export const POST = api(async ({ req, user }) => {
  const b = await body(req);
  const name = str(b.name, "Название", 80);
  const client = str(b.client, "Клиент", 80, 0), description = str(b.description, "Описание", 2000, 0);
  const wanted = str(b.repo, "Репозиторий", 220, 0).replace(/^https?:\/\/github\.com\//i, "").replace(/(\.git)?\/?$/, "");
  const id = newId(), now = Date.now();
  let repo: string | null = null, branch: string | null = null;
  if (wanted) {
    const info = await repoInfo(wanted);
    repo = info.full_name; branch = info.default_branch;
    try { await importRepo(id, repo, branch); } catch (e) { await rm(ws.root(id), { recursive: true, force: true }); throw e; }
  } else await ws.create(id);
  insert("projects", { id, name, client, description, repo, base_branch: branch, preview_token: randomBytes(16).toString("hex"), created_by: user.id, created_at: now, updated_at: now });
  log({ actor: "user", userId: user.id, kind: "project", text: `создаёт проект «${name}»`, projectId: id });
  publish({ t: "refresh" });
  return { project: projectById(id) };
});
