import { all, one } from "./db.ts";
import { monthStart } from "./budget.ts";
import { siteRoot } from "./workspace.ts";
import type { Activity, Design, Member, Message, Project, Run, Step, Task } from "./types.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const project = (r: any): Project => ({
  id: r.id, name: r.name, client: r.client, description: r.description, status: r.status, repo: r.repo, baseBranch: r.base_branch,
  previewToken: r.preview_token, liveUrl: r.live_url, createdAt: r.created_at, updatedAt: r.updated_at,
  hasPreview: siteRoot(r.id) !== null, spent: Number(r.spent), runs: Number(r.runs),
});
const P = `SELECT p.*, (SELECT COALESCE(SUM(cost),0) FROM usage WHERE project_id=p.id) spent, (SELECT COUNT(*) FROM runs WHERE project_id=p.id) runs FROM projects p`;
export const projects = () => all(`${P} WHERE p.status!='archived' ORDER BY p.updated_at DESC`).map(project);
export const projectById = (id: string) => { const r = one(`${P} WHERE p.id=?`, id); return r ? project(r) : null; };

const message = (r: any): Message => ({
  id: r.id, projectId: r.project_id, userId: r.user_id, author: r.role === "assistant" ? "Claude" : r.name ?? "Кто-то", color: r.color ?? "#4fe3f0",
  role: r.role, content: r.content, runId: r.run_id, designIds: JSON.parse(r.design_ids), model: r.model, cost: r.cost, demo: !!r.demo, createdAt: r.created_at,
});
const M = "SELECT m.*, u.name, u.color FROM messages m LEFT JOIN users u ON u.id=m.user_id";
export const messages = (projectId: string | null, limit = 80) =>
  all(`${M} WHERE m.project_id IS ? ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`, projectId, limit).map(message).reverse();
export const messageById = (id: string) => message(one(`${M} WHERE m.id=?`, id));

const runRow = (r: any): Run => ({
  id: r.id, projectId: r.project_id, projectName: r.project_name, previewToken: r.preview_token, userId: r.user_id, author: r.author ?? "Кто-то", prompt: r.prompt, model: r.model,
  status: r.status, demo: !!r.demo, summary: r.summary, error: r.error, plan: JSON.parse(r.plan), cost: r.cost, startedAt: r.started_at,
  finishedAt: r.finished_at, commit: r.commit_sha, prUrl: r.pr_url,
});
const R = "SELECT r.*, p.name project_name, p.preview_token, u.name author FROM runs r JOIN projects p ON p.id=r.project_id LEFT JOIN users u ON u.id=r.user_id";
export const runs = (limit = 40, projectId?: string) =>
  (projectId ? all(`${R} WHERE r.project_id=? ORDER BY r.started_at DESC LIMIT ?`, projectId, limit) : all(`${R} ORDER BY r.started_at DESC LIMIT ?`, limit)).map(runRow);
export const runById = (id: string) => { const r = one(`${R} WHERE r.id=?`, id); return r ? runRow(r) : null; };

const step = (r: any): Step => ({ id: r.id, runId: r.run_id, kind: r.kind, title: r.title, path: r.path, diff: r.diff, added: r.added, removed: r.removed, ok: !!r.ok, createdAt: r.created_at });
export const steps = (runId: string) => all("SELECT * FROM steps WHERE run_id=? ORDER BY created_at, rowid", runId).map(step);

export const tasks = (): Task[] =>
  all(`SELECT t.*, p.name project_name, u.name assignee, u.color FROM tasks t LEFT JOIN projects p ON p.id=t.project_id LEFT JOIN users u ON u.id=t.assignee_id
    WHERE t.status!='done' OR t.done_at>? ORDER BY t.created_at DESC`, Date.now() - 30 * 86_400_000).map((r: any) => ({
    id: r.id, title: r.title, projectId: r.project_id, projectName: r.project_name, assigneeId: r.assignee_id, assignee: r.ai ? "Claude" : r.assignee,
    assigneeColor: r.color, ai: !!r.ai, status: r.status, runId: r.run_id, createdAt: r.created_at, doneAt: r.done_at,
  }));

export const designs = (): Design[] =>
  all("SELECT d.*, p.name project_name, u.name author FROM designs d LEFT JOIN projects p ON p.id=d.project_id LEFT JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC").map((r: any) => ({
    id: r.id, title: r.title, sourceUrl: r.source_url, tag: r.tag, projectId: r.project_id, projectName: r.project_name, author: r.author ?? "Кто-то",
    width: r.width, height: r.height, createdAt: r.created_at,
  }));

export const activity = (limit = 30): Activity[] =>
  all("SELECT a.*, u.name, u.color FROM activity a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?", limit).map((r: any) => ({
    id: r.id, actor: r.actor, name: r.actor === "ai" ? "Claude" : r.name ?? "Кто-то", color: r.actor === "ai" ? "#4fe3f0" : r.color ?? "#9aa7cf",
    kind: r.kind, text: r.text, projectId: r.project_id, runId: r.run_id, createdAt: r.created_at,
  }));

export const members = (): Member[] =>
  all("SELECT u.*, (SELECT COALESCE(SUM(cost),0) FROM usage WHERE user_id=u.id AND created_at>=?) spent FROM users u WHERE active=1 ORDER BY created_at", monthStart()).map((r: any) => ({
    id: r.id, name: r.name, email: r.email, role: r.role, color: r.color, lastSeen: r.last_seen, spent: Number(r.spent),
  }));

/** Семь последних дней, от старого к сегодняшнему. */
export function weekStats() {
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d.getTime(); });
  const series = (expr: string, from: string, at: string) => {
    const out = days.map(() => 0);
    for (const r of all<{ v: number; at: number }>(`SELECT ${expr} v, ${at} at FROM ${from} AND ${at}>=?`, days[0]!)) out[days.findLastIndex((d) => r.at >= d)]! += Number(r.v);
    return out;
  };
  return {
    runs: series("1", "runs WHERE status='done'", "finished_at"),
    work: series("finished_at-started_at", "runs WHERE status='done'", "finished_at"),
    lines: series("added", "steps WHERE added>0", "created_at"),
    tasks: series("1", "tasks WHERE status='done'", "done_at"),
  };
}
