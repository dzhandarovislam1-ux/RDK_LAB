import type Anthropic from "@anthropic-ai/sdk";
import { promises as fs } from "node:fs";
import path from "node:path";
import { log } from "../activity.ts";
import { Oops } from "../api.ts";
import { publish } from "../bus.ts";
import { DATA, insert, newId, one, run as sql } from "../db.ts";
import { messageById, messages as history, projectById, runById } from "../queries.ts";
import type { Message, ModelKey, PlanItem, Step, User } from "../types.ts";
import * as ws from "../workspace.ts";
import { demoBuild } from "./demo.ts";
import { converse, explain, hasKey } from "./loop.ts";
import { BUILD_SYSTEM } from "./prompts.ts";
import { BUILD_TOOLS, runTool, type Sink, type StepIn } from "./tools.ts";

interface Live { projectId: string; abort: AbortController; path: string; code: string; sent: string; note: string }
const g = globalThis as unknown as { __rdkRuns?: Map<string, Live>; __rdkBusy?: Set<string> };
const active = (g.__rdkRuns ??= new Map<string, Live>());
/** Проекты, файлы которых сейчас кто-то меняет: задача ИИ, возврат версии или обмен с GitHub. */
const busy = (g.__rdkBusy ??= new Set<string>());
const MAX_PARALLEL = 3;

export const liveOf = (runId: string) => {
  const l = active.get(runId);
  return l ? { path: l.path, code: l.sent, note: l.note } : null;
};
export const cancelRun = (runId: string) => {
  const l = active.get(runId);
  l?.abort.abort();
  return !!l;
};
export async function exclusive<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
  if (busy.has(projectId)) throw new Oops("С файлами этого проекта уже идёт работа. Дождитесь её окончания.", 409);
  busy.add(projectId);
  try { return await fn(); } finally { busy.delete(projectId); }
}

interface NewMessage {
  projectId: string | null; userId: string | null; role: "user" | "assistant"; content: string;
  runId?: string; designIds?: string[]; model?: string; cost?: number; demo?: boolean;
}
export function postMessage(o: NewMessage): Message {
  const id = newId();
  insert("messages", {
    id, project_id: o.projectId, user_id: o.userId, role: o.role, content: o.content, run_id: o.runId ?? null,
    design_ids: JSON.stringify(o.designIds ?? []), model: o.model ?? null, cost: o.cost ?? 0, demo: o.demo ? 1 : 0, created_at: Date.now(),
  });
  const message = messageById(id);
  publish({ t: "message", message });
  return message;
}

/** Картинки-референсы для Claude. */
export async function imageBlocks(designIds: string[]) {
  const out: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const id of designIds) {
    const d = one<{ mime: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; title: string }>("SELECT mime,title FROM designs WHERE id=?", id);
    const data = d && (await fs.readFile(path.join(DATA, "designs", id)).catch(() => null));
    if (!d || !data) continue;
    out.push({ type: "text", text: `Референс «${d.title}»:` });
    out.push({ type: "image", source: { type: "base64", media_type: d.mime, data: data.toString("base64") } });
  }
  return out;
}

const short = (s: string) => {
  const line = s.replace(/\s+/g, " ").trim();
  return line.length > 90 ? line.slice(0, 88) + "…" : line;
};

interface Start { user: User; projectId: string; prompt: string; model: ModelKey; designIds: string[]; taskId?: string | null }

export function startRun(o: Start) {
  const project = projectById(o.projectId);
  if (!project || project.status === "archived") throw new Oops("Проект не найден", 404);
  if (active.size >= MAX_PARALLEL) throw new Oops("Claude уже ведёт три задачи сразу. Дождитесь, пока одна закончится.", 409);
  if (busy.has(o.projectId)) throw new Oops("Claude уже работает над этим проектом. Дождитесь окончания или остановите задачу.", 409);
  busy.add(o.projectId);

  const id = newId();
  const demo = !hasKey();
  const live: Live = { projectId: o.projectId, abort: new AbortController(), path: "", code: "", sent: "", note: "" };
  active.set(id, live);
  const now = Date.now();
  insert("runs", { id, project_id: o.projectId, user_id: o.user.id, prompt: o.prompt, model: o.model, status: "running", demo: demo ? 1 : 0, started_at: now });
  sql("UPDATE projects SET updated_at=? WHERE id=?", now, o.projectId);
  if (o.taskId) sql("UPDATE tasks SET status='doing', ai=1, assignee_id=NULL, run_id=? WHERE id=?", id, o.taskId);

  const past = history(o.projectId, 12).filter((m) => !m.demo);
  postMessage({ projectId: o.projectId, userId: o.user.id, role: "user", content: o.prompt, runId: id, designIds: o.designIds });
  log({ actor: "user", userId: o.user.id, kind: "run", text: `поручает Claude: ${short(o.prompt)}`, projectId: o.projectId, runId: id });
  const run = runById(id)!;
  publish({ t: "run", run });

  const about = [project.client && `Клиент: ${project.client}`, project.description && `О проекте: ${project.description}`].filter(Boolean).join("\n");
  void work({ ...o, id, demo, live, past, name: project.name, about });
  return run;
}

interface Job extends Start { id: string; demo: boolean; live: Live; past: Message[]; name: string; about: string }

async function work(o: Job) {
  const { id, live, projectId } = o;
  let cost = 0;
  let plan: PlanItem[] = [];
  let reset = true;
  let pending = "";
  let timer: NodeJS.Timeout | null = null;

  const save = (s: StepIn) => {
    const step: Step = {
      id: newId(), runId: id, kind: s.kind, title: s.title.slice(0, 1200), path: s.path ?? null, diff: s.diff ?? null,
      added: s.added ?? 0, removed: s.removed ?? 0, ok: s.ok ?? true, createdAt: Date.now(),
    };
    insert("steps", {
      id: step.id, run_id: id, kind: step.kind, title: step.title, path: step.path, diff: step.diff,
      added: step.added, removed: step.removed, ok: step.ok ? 1 : 0, created_at: step.createdAt,
    });
    publish({ t: "step", step });
  };
  const flushCode = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (pending) publish({ t: "code", runId: id, path: live.path, text: pending, reset });
    pending = "";
    reset = false;
    live.sent = live.code;
  };
  /** Заметка закончилась: переносим её из живой строки в историю шагов. */
  const closeNote = () => {
    if (live.note.trim()) save({ kind: "note", title: live.note.trim() });
    live.note = "";
  };
  const sink: Sink = {
    step: (s) => { flushCode(); save(s); live.path = ""; live.code = ""; live.sent = ""; },
    plan: (p) => { plan = p; sql("UPDATE runs SET plan=? WHERE id=?", JSON.stringify(p), id); publish({ t: "run", run: runById(id)! }); },
  };
  const onText = (delta: string, fresh: boolean) => {
    if (fresh) closeNote();
    live.note += delta;
    publish({ t: "note", runId: id, text: delta, reset: fresh });
  };
  const onToolInput = (tool: string, values: Record<string, string>, added: Record<string, string>, fresh: boolean) => {
    if (fresh) closeNote();
    const add = added.contents ?? added.new_text;
    if (add === undefined || (tool !== "write_file" && tool !== "edit_file")) return;
    if (!live.code) { flushCode(); live.path = values.path ?? ""; reset = true; }
    live.code += add;
    pending += add;
    timer ??= setTimeout(flushCode, 70);
  };
  const execute = (name: string, input: Record<string, unknown>) => { closeNote(); return runTool(projectId, name, input, sink); };

  let status: "done" | "failed" | "cancelled" = "done";
  let summary = "";
  let error: string | null = null;
  let commit: string | null = null;
  try {
    await ws.commit(projectId, "Изменения до задачи");
    save({ kind: "start", title: o.demo ? "Демо-режим: показываю заготовленный пример" : "Claude взял задачу" });
    if (o.demo) {
      summary = await demoBuild({ projectId, name: o.name, signal: live.abort.signal, onText, onToolInput, execute });
    } else {
      const files = await ws.listFiles(projectId, 200);
      const talk = o.past.map((m) => `[${m.author}]: ${m.content.slice(0, 1500)}`).join("\n\n");
      const context = [
        `Проект: ${o.name}`, o.about,
        files.length ? `Файлы:\n${files.map((f) => f.path).join("\n")}` : "Файлов пока нет.",
        talk && `Что обсуждали раньше:\n${talk}`,
      ].filter(Boolean).join("\n\n");
      const task = `<context>\n${context}\n</context>\n\nЗадача от ${o.user.name}:\n${o.prompt}`;
      summary = await converse({
        who: { userId: o.user.id, projectId, runId: id }, model: o.model, effort: "medium", system: BUILD_SYSTEM, tools: BUILD_TOOLS,
        messages: [{ role: "user", content: [...(await imageBlocks(o.designIds)), { type: "text", text: task }] }],
        maxTurns: 40, maxTokens: 32_000, signal: live.abort.signal, onText, onToolInput, execute,
        onCost: (c) => { cost += c; sql("UPDATE runs SET cost=? WHERE id=?", cost, id); publish({ t: "run", run: runById(id)! }); },
      });
    }
  } catch (e) {
    if (live.abort.signal.aborted) {
      status = "cancelled";
      error = "Остановлено человеком. Всё, что успело записаться, сохранено.";
    } else {
      status = "failed";
      error = explain(e);
      save({ kind: "error", title: error, ok: false });
    }
  }
  if (timer) clearTimeout(timer);
  try {
    commit = await ws.commit(projectId, (status === "done" ? "" : "Не закончено: ") + short(o.prompt));
    if (commit) save({ kind: "commit", title: "Версия сохранена", path: commit.slice(0, 7) });
  } catch (e) {
    console.error(e);
    status = "failed";
    error = "Не удалось сохранить версию. Файлы остались на месте.";
  }

  if (status === "done") plan = plan.map((p) => ({ ...p, status: "done" }));
  const now = Date.now();
  const ok = status === "done";
  sql("UPDATE runs SET status=?, summary=?, error=?, plan=?, cost=?, finished_at=?, commit_sha=? WHERE id=?", status, summary || null, error, JSON.stringify(plan), cost, now, commit, id);
  sql("UPDATE projects SET updated_at=? WHERE id=?", now, projectId);
  sql("UPDATE tasks SET status=?, done_at=? WHERE run_id=?", ok ? "done" : "todo", ok ? now : null, id);
  active.delete(id);
  busy.delete(projectId);
  postMessage({ projectId, userId: null, role: "assistant", content: ok ? summary || "Готово." : error!, runId: id, model: o.model, cost, demo: o.demo });
  const verb = ok ? "закончил" : status === "cancelled" ? "остановлен" : "не справился";
  log({ actor: "ai", userId: null, kind: status, projectId, runId: id, text: `${verb}: ${short(o.prompt)}` });
  publish({ t: "run", run: runById(id)! });
  publish({ t: "refresh" });
}
