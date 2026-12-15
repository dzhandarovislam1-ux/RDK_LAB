import { NextResponse } from "next/server";
import { currentUser } from "./auth.ts";
import { BudgetError } from "./budget.ts";
import { PathError } from "./safe-path.ts";
import type { User } from "./types.ts";

/** Ошибка, текст которой можно показать человеку. */
export class Oops extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

type Ctx<P> = { params: Promise<P> };
type Handler<P> = (o: { req: Request; user: User; params: P }) => Promise<unknown> | unknown;

/** Запрос должен прийти с самой панели, а не с чужой страницы или из предпросмотра сайта. */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try { return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host")); } catch { return false; }
}

export function fail(e: unknown) {
  if (e instanceof Oops) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof BudgetError || e instanceof PathError) return NextResponse.json({ error: e.message }, { status: 400 });
  console.error(e);
  return NextResponse.json({ error: "Что-то сломалось на сервере. Подробности в его журнале." }, { status: 500 });
}

export function api<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      if (req.method !== "GET" && !sameOrigin(req)) throw new Oops("Запрос отклонён", 403);
      const user = await currentUser();
      if (!user) throw new Oops("Сначала войдите", 401);
      const out = await handler({ req, user, params: await ctx.params });
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) { return fail(e); }
  };
}

export const admin = (u: User) => { if (u.role !== "admin") throw new Oops("Это может только администратор", 403); };

export async function body(req: Request): Promise<Record<string, unknown>> {
  try { const b = await req.json(); if (b && typeof b === "object") return b; } catch { /* ниже */ }
  throw new Oops("Пустой запрос");
}
export function str(v: unknown, name: string, max: number, min = 1): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length < min) throw new Oops(min > 1 ? `${name}: минимум ${min} символов` : `Заполните поле «${name}»`);
  if (s.length > max) throw new Oops(`${name}: максимум ${max} символов`);
  return s;
}
export const ids = (v: unknown, max = 4) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[0-9a-f]{16}$/.test(x)).slice(0, max) : []);
export const optId = (v: unknown) => (typeof v === "string" && /^[0-9a-f]{16}$/.test(v) ? v : null);
