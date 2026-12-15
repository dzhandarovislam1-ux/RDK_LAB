import { all, insert, newId, one, setting } from "./db.ts";
import { costOf, MODELS, priceOf, type TokenUsage } from "./models.ts";
import type { Budget } from "./types.ts";

export class BudgetError extends Error {}

const g = globalThis as unknown as { __rdkReserved?: Map<symbol, { userId: string; runId: string | null; cost: number }> };
/** Деньги под запросы, которые идут прямо сейчас. Без этого параллельные задачи вместе вышли бы за лимит. */
const reserved = (g.__rdkReserved ??= new Map());

export const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
const sum = (sql: string, ...args: (string | number)[]) => Number(one<{ s: number }>(`SELECT COALESCE(SUM(cost),0) s FROM usage WHERE ${sql}`, ...args)!.s);
const usd = (v: string) => Math.round(Number(v) * 1e6);

export const limits = () => ({ month: usd(setting("budget.month", "35")), user: usd(setting("budget.user", "0")), run: usd(setting("budget.run", "3")) });

export function budget(): Budget {
  const l = limits(), from = monthStart();
  const days = all<{ day: string; cost: number }>("SELECT date(created_at/1000,'unixepoch','localtime') day, SUM(cost) cost FROM usage WHERE created_at>=? GROUP BY day", from);
  const models = all<{ model: string; cost: number }>("SELECT model, SUM(cost) cost FROM usage WHERE created_at>=? GROUP BY model ORDER BY cost DESC", from);
  return {
    limit: l.month, perRun: l.run, perUser: l.user, spent: sum("created_at>=?", from),
    reserved: [...reserved.values()].reduce((a, r) => a + r.cost, 0), byDay: days,
    byModel: models.map((m) => ({ label: Object.values(MODELS).find((x) => x.id === m.model)?.label ?? m.model, cost: m.cost })),
  };
}

const MIN_OUTPUT = 1500;

/** Проверяет лимиты и резервирует худшую возможную цену запроса. Возвращает, сколько токенов ответа можно себе позволить. */
export function reserve(o: { userId: string; runId: string | null; model: string; promptTokens: number; maxTokens: number }) {
  const l = limits(), from = monthStart();
  const held = (f: (r: { userId: string; runId: string | null }) => boolean) => [...reserved.values()].filter(f).reduce((a, r) => a + r.cost, 0);
  const left = [{ name: "Месячный лимит на ИИ исчерпан", v: l.month - sum("created_at>=?", from) - held(() => true) }];
  if (l.user) left.push({ name: "Ваш личный лимит на месяц исчерпан", v: l.user - sum("created_at>=? AND user_id=?", from, o.userId) - held((r) => r.userId === o.userId) });
  if (o.runId && l.run) left.push({ name: "Достигнут лимит на одну задачу", v: l.run - sum("run_id=?", o.runId) - held((r) => r.runId === o.runId) });
  const tight = left.reduce((a, b) => (b.v < a.v ? b : a));
  const p = priceOf(o.model, o.promptTokens);
  const input = o.promptTokens * p.write;
  const maxTokens = Math.min(o.maxTokens, Math.floor((tight.v - input) / p.out));
  if (maxTokens < Math.min(MIN_OUTPUT, o.maxTokens)) throw new BudgetError(`${tight.name}. Администратор может изменить его на странице «Команда».`);
  const key = Symbol();
  reserved.set(key, { userId: o.userId, runId: o.runId, cost: input + maxTokens * p.out });
  return { maxTokens, release: () => void reserved.delete(key) };
}

export function charge(o: { userId: string; projectId: string | null; runId: string | null }, parts: { model: string; usage: TokenUsage }[]) {
  let total = 0;
  for (const { model, usage: u } of parts) {
    const cost = costOf(model, u);
    total += cost;
    insert("usage", { id: newId(), user_id: o.userId, project_id: o.projectId, run_id: o.runId, model, input: u.input, output: u.output,
      cache_read: u.cacheRead, cache_write: u.cacheWrite, cost, created_at: Date.now() });
  }
  return total;
}
