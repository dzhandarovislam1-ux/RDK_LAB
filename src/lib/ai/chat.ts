import { Oops } from "../api.ts";
import { publish } from "../bus.ts";
import { messages as history, projectById } from "../queries.ts";
import type { Message, ModelKey, User } from "../types.ts";
import { imageBlocks, postMessage } from "./build.ts";
import { converse, explain, hasKey, type Msg } from "./loop.ts";
import { CHAT_SYSTEM } from "./prompts.ts";
import { READ_TOOLS, runTool } from "./tools.ts";

interface Job { abort: AbortController; text: string }
const g = globalThis as unknown as { __rdkChats?: Map<string, Job> };
const active = (g.__rdkChats ??= new Map<string, Job>());

const channelOf = (projectId: string | null) => projectId ?? "team";
/** Уже написанная часть ответа, если Claude отвечает прямо сейчас. */
export const answering = (projectId: string | null) => active.get(channelOf(projectId))?.text ?? null;
export const stopChat = (projectId: string | null) => active.get(channelOf(projectId))?.abort.abort();

interface Ask { user: User; projectId: string | null; text: string; model: ModelKey; designIds: string[] }

export function ask(o: Ask) {
  const channel = channelOf(o.projectId);
  if (o.projectId && !projectById(o.projectId)) throw new Oops("Проект не найден", 404);
  if (active.has(channel)) throw new Oops("Claude ещё отвечает на предыдущее сообщение.", 409);
  const job: Job = { abort: new AbortController(), text: "" };
  active.set(channel, job);
  const message = postMessage({ projectId: o.projectId, userId: o.user.id, role: "user", content: o.text, designIds: o.designIds });
  publish({ t: "chat", channel, text: "" });
  void answer(o, channel, job);
  return message;
}

const DEMO_ANSWER = `Это **демо-режим**: ключ Claude ещё не подключён, поэтому отвечает заготовка, а не ИИ.

Чтобы здесь заработал настоящий Claude:
1. Создайте ключ на platform.claude.com
2. Впишите его в файл \`.env.local\` как \`ANTHROPIC_API_KEY\`
3. Перезапустите панель

А пока можно посмотреть, как выглядит работа ИИ: откройте проект и выберите режим **«Создать»**.`;

function toMessages(list: Message[]): Msg[] {
  return list
    .slice(list.findIndex((m) => m.role === "user"))
    .map((m) => ({ role: m.role, content: m.role === "user" ? `[${m.author}]: ${m.content}` : m.content }));
}

async function answer(o: Ask, channel: string, job: Job) {
  const push = (t: string) => { job.text += t; publish({ t: "chat", channel, text: t }); };
  const demo = !hasKey();
  let cost = 0;
  let content: string;
  try {
    if (demo) {
      for (const part of DEMO_ANSWER.match(/[\s\S]{1,14}/g)!) {
        job.abort.signal.throwIfAborted();
        push(part);
        await new Promise((r) => setTimeout(r, 22));
      }
      content = DEMO_ANSWER;
    } else {
      const project = o.projectId ? projectById(o.projectId) : null;
      const list = toMessages(history(o.projectId, 30).filter((m) => !m.demo));
      const images = await imageBlocks(o.designIds);
      const last = list.at(-1)!;
      if (images.length) last.content = [...images, { type: "text", text: last.content as string }];
      const where = project
        ? `Сейчас открыт проект «${project.name}». ${project.client ? `Клиент: ${project.client}. ` : ""}${project.description}`
        : "Это общий чат команды, не привязанный к проекту.";
      content = await converse({
        who: { userId: o.user.id, projectId: o.projectId, runId: null }, model: o.model, effort: o.model === "fast" ? "medium" : "low",
        system: `${CHAT_SYSTEM}\n\n${where}`, messages: list, tools: project ? READ_TOOLS : [],
        maxTurns: 10, maxTokens: 8000, signal: job.abort.signal,
        onText: (d, fresh) => push(fresh && job.text ? "\n\n" + d : d),
        execute: (name, input) => runTool(o.projectId!, name, input, { step: () => {}, plan: () => {} }),
        onCost: (c) => { cost += c; },
      });
    }
  } catch (e) {
    content = job.abort.signal.aborted ? `${job.text}\n\n_Остановлено._`.trim() : explain(e);
  }
  active.delete(channel);
  postMessage({ projectId: o.projectId, userId: null, role: "assistant", content: content || "…", model: o.model, cost, demo });
  publish({ t: "chat", channel, text: "", done: true });
}
