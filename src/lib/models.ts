import type { ModelKey } from "./types.ts";

/** Цены в долларах за миллион токенов: вход, выход, чтение кэша. Запись в кэш стоит 1.25 от входа. */
export const PRICES: Record<string, { in: number; out: number; read: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5, read: 0.01 },
  "claude-sonnet-5-5": { in: 2, out: 10, read: 0.1 },
  "claude-sonnet-5": { in: 2, out: 10, read: 0.2 },
  "claude-opus-5-5": { in: 4, out: 20, read: 0.2 },
};
/** Неизвестная модель считается по самой дорогой цене Opus, чтобы не занизить расход. */
const UNKNOWN = { in: 5, out: 25, read: 0.5 };
/** У Haiku длинный запрос (больше 100 тысяч токенов) стоит в 5 раз дороже. */
const HAIKU_LONG = 100_000;

export const MODELS: Record<ModelKey, { id: string; label: string; hint: string }> = {
  fast: { id: "claude-haiku-5-5", label: "Haiku 5.5", hint: "Быстро и дёшево: вопросы, мелкие правки" },
  main: { id: "claude-sonnet-5-5", label: "Sonnet 5.5", hint: "Основная: сайты и код" },
  max: { id: "claude-opus-5-5", label: "Opus 5.5", hint: "Для сложного, примерно вдвое дороже" },
};
export const isModelKey = (v: unknown): v is ModelKey => v === "fast" || v === "main" || v === "max";

export interface TokenUsage { input: number; output: number; cacheRead: number; cacheWrite: number }

export function priceOf(model: string, promptTokens: number) {
  const p = PRICES[model] ?? UNKNOWN;
  const k = model === "claude-haiku-5-5" && promptTokens > HAIKU_LONG ? 5 : 1;
  return { in: p.in * k, out: p.out * k, read: p.read * k, write: p.in * 1.25 * k };
}

/** Стоимость в микродолларах: 1 доллар за миллион токенов и есть 1 микродоллар за токен. */
export function costOf(model: string, u: TokenUsage): number {
  const p = priceOf(model, u.input + u.cacheRead + u.cacheWrite);
  return Math.ceil(u.input * p.in + u.output * p.out + u.cacheRead * p.read + u.cacheWrite * p.write);
}
