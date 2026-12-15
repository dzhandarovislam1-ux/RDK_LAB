import Anthropic from "@anthropic-ai/sdk";
import { BudgetError, charge, reserve } from "../budget.ts";
import { MODELS, type TokenUsage } from "../models.ts";
import { PathError } from "../safe-path.ts";
import { StreamFields } from "../stream-field.ts";
import type { ModelKey } from "../types.ts";

export type Msg = Anthropic.Beta.BetaMessageParam;
export type Tool = Anthropic.Beta.BetaTool;
export interface ToolOut { text: string; error?: boolean }
export class AiError extends Error {}

export const hasKey = () => !!process.env.ANTHROPIC_API_KEY;

export interface LoopOptions {
  who: { userId: string; projectId: string | null; runId: string | null };
  model: ModelKey;
  effort: "low" | "medium" | "high";
  system: string;
  messages: Msg[];
  tools: Tool[];
  maxTurns: number;
  maxTokens: number;
  signal: AbortSignal;
  /** Кусок видимого текста или заметки. fresh означает начало нового блока. */
  onText: (delta: string, fresh: boolean) => void;
  /** Аргументы инструмента по мере написания: все значения и только что добавленное. */
  onToolInput?: (tool: string, values: Record<string, string>, added: Record<string, string>, fresh: boolean) => void;
  execute: (name: string, input: Record<string, unknown>) => Promise<ToolOut>;
  onCost: (microUsd: number) => void;
}

/** Грубая оценка сверху: кириллица даёт примерно токен на 2 символа, картинка до 1600 токенов. */
function estimate(system: string, tools: Tool[], messages: Msg[]) {
  let images = 0;
  const chars = JSON.stringify([system, tools, messages], (k, v) => {
    if (k === "data" && typeof v === "string" && v.length > 2000) { images++; return ""; }
    return v;
  }).length;
  return Math.ceil(chars / 2) + images * 1600;
}

type ApiUsage = { input_tokens: number | null; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
const usageOf = (u: ApiUsage): TokenUsage => ({
  input: u.input_tokens ?? 0, output: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0,
});

/** Один разговор с Claude: запрос, инструменты, снова запрос, пока работа не закончена. Возвращает последний текст. */
export async function converse(o: LoopOptions): Promise<string> {
  const client = new Anthropic();
  const model = MODELS[o.model].id;
  const messages = [...o.messages];
  // У Haiku нет промежуточных заметок и запасной модели, поэтому эти параметры ей не отправляются.
  const rich = o.model !== "fast";
  let brokenJson = 0;

  for (let turn = 0; turn < o.maxTurns; turn++) {
    const slot = reserve({ userId: o.who.userId, runId: o.who.runId, model, promptTokens: estimate(o.system, o.tools, messages), maxTokens: o.maxTokens });
    let partial: TokenUsage | null = null;
    let seen = 0;
    let message: Anthropic.Beta.BetaMessage;
    try {
      const stream = client.beta.messages.stream({
        model, max_tokens: slot.maxTokens, system: o.system, messages, tools: o.tools,
        cache_control: { type: "ephemeral" },
        output_config: { effort: o.effort },
        ...(rich
          ? {
              thinking: { type: "adaptive" as const, display: "updates" as const },
              fallbacks: "default" as const,
              betas: ["server-side-fallback-2026-07-01", "thinking-display-updates-2026-08-18"],
            }
          : { thinking: { type: "adaptive" as const } }),
      }, { signal: o.signal });

      let fields: StreamFields | null = null;
      let tool = "";
      let fresh = true;
      for await (const ev of stream) {
        if (ev.type === "message_start") partial = usageOf(ev.message.usage);
        else if (ev.type === "message_delta") { if (partial) partial.output = ev.usage.output_tokens; }
        else if (ev.type === "content_block_start") {
          fresh = true;
          fields = null;
          if (ev.content_block.type === "tool_use") { tool = ev.content_block.name; fields = new StreamFields(); }
        } else if (ev.type === "content_block_delta") {
          const d = ev.delta;
          const text = d.type === "text_delta" ? d.text : d.type === "thinking_delta" ? d.thinking : "";
          if (text) { seen += text.length; o.onText(text, fresh); fresh = false; }
          if (d.type === "input_json_delta" && fields) {
            seen += d.partial_json.length;
            const added = fields.feed(d.partial_json);
            if (Object.keys(added).length) { o.onToolInput?.(tool, fields.values, added, fresh); fresh = false; }
          }
        }
      }
      message = await stream.finalMessage();
      partial = null;
      const tries = message.usage.iterations;
      o.onCost(charge(o.who, tries?.length
        ? tries.map((i) => ({ model: "model" in i && i.model ? i.model : message.model, usage: usageOf(i) }))
        : [{ model: message.model, usage: usageOf(message.usage) }]));
      brokenJson = 0;
    } catch (e) {
      // Запрос оборвался, но уже написанное всё равно оплачивается: записываем оценку.
      if (partial) o.onCost(charge(o.who, [{ model, usage: { ...partial, output: Math.max(partial.output, Math.ceil(seen / 2)) } }]));
      if (o.signal.aborted || e instanceof Anthropic.APIError || ++brokenJson > 2) throw e;
      continue;
    } finally {
      slot.release();
    }

    if (message.stop_reason === "refusal") throw new AiError("Claude отказался выполнять этот запрос по правилам безопасности. Попробуйте сформулировать иначе.");
    messages.push({ role: "assistant", content: message.content });
    if (message.stop_reason === "pause_turn") continue;

    const calls = message.content.filter((b) => b.type === "tool_use");
    const text = message.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    if (message.stop_reason === "max_tokens") {
      if (calls.length) throw new AiError("Файл не поместился в один ответ. Разбейте задачу на части или увеличьте лимит на задачу.");
      return text + "\n\n_Ответ обрезан по длине._";
    }
    if (!calls.length) return text;

    // Ответы на все вызовы должны уйти одним сообщением.
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const c of calls) {
      o.signal.throwIfAborted();
      const input = c.input && typeof c.input === "object" ? (c.input as Record<string, unknown>) : {};
      const r = await o.execute(c.name, input);
      results.push({ type: "tool_result", tool_use_id: c.id, content: r.text, is_error: r.error ?? false });
    }
    messages.push({ role: "user", content: results });
  }
  throw new AiError("Работа оказалась слишком длинной и остановлена. Всё сделанное сохранено: продолжите следующей задачей.");
}

export function explain(e: unknown): string {
  if (e instanceof AiError || e instanceof BudgetError || e instanceof PathError) return e.message;
  if (e instanceof Anthropic.AuthenticationError) return "Ключ Claude не подходит. Проверьте ANTHROPIC_API_KEY в .env.local.";
  if (e instanceof Anthropic.PermissionDeniedError) return "У ключа Claude нет доступа к этой модели.";
  if (e instanceof Anthropic.RateLimitError) return "Слишком много запросов к Claude. Подождите минуту и повторите.";
  if (e instanceof Anthropic.BadRequestError) return `Claude не принял запрос: ${e.message.slice(0, 240)}`;
  if (e instanceof Anthropic.APIConnectionError) return "Нет связи с Claude. Проверьте интернет на сервере.";
  if (e instanceof Anthropic.APIError) return "Claude временно недоступен. Попробуйте через пару минут.";
  console.error(e);
  return "Внутренняя ошибка панели. Подробности в журнале сервера.";
}
