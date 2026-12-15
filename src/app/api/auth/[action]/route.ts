import { NextResponse } from "next/server";
import { log } from "@/lib/activity";
import { body, fail, Oops, sameOrigin, str } from "@/lib/api";
import { createUser, DUMMY, endSession, hasUsers, sha, startSession, verify } from "@/lib/auth";
import { one, run } from "@/lib/db";

const g = globalThis as unknown as { __rdkTries?: Map<string, { n: number; until: number }> };
const tries = (g.__rdkTries ??= new Map());
/** Не больше 8 неудачных попыток за 10 минут на одну почту или код. */
function attempt(key: string) {
  const now = Date.now();
  if (tries.size > 5000) tries.clear();
  const t = tries.get(key);
  if (t && t.until > now && t.n >= 8) throw new Oops("Слишком много попыток. Подождите 10 минут.", 429);
  tries.set(key, t && t.until > now ? { n: t.n + 1, until: t.until } : { n: 1, until: now + 600_000 });
}

const person = (b: Record<string, unknown>) => {
  const email = str(b.email, "Почта", 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Oops("Почта указана с ошибкой");
  return { name: str(b.name, "Имя", 40), email, password: str(b.password, "Пароль", 200, 10) };
};

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  try {
    if (!sameOrigin(req)) throw new Oops("Запрос отклонён", 403);
    const { action } = await ctx.params;
    if (action === "logout") { await endSession(); return NextResponse.json({ ok: true }); }
    const b = await body(req);

    if (action === "login") {
      const email = str(b.email, "Почта", 120).toLowerCase();
      attempt(email);
      const u = one<{ id: string; password: string }>("SELECT id,password FROM users WHERE email=? AND active=1", email);
      const ok = await verify(String(b.password ?? "").trim(), u?.password ?? DUMMY);
      if (!u || !ok) throw new Oops("Почта или пароль не подходят", 401);
      tries.delete(email);
      await startSession(u.id);
      return NextResponse.json({ ok: true });
    }
    if (action === "setup") {
      if (hasUsers()) throw new Oops("Первый аккаунт уже создан. Попросите приглашение.", 403);
      const code = process.env.SETUP_CODE;
      if (!code && process.env.NODE_ENV === "production") throw new Oops("На сервере не задан SETUP_CODE. Впишите его в .env.local и перезапустите панель.", 403);
      if (code) { attempt("setup"); if (sha(String(b.code ?? "").trim()) !== sha(code)) throw new Oops("Код первого входа не подходит", 403); }
      const p = person(b);
      const id = await createUser({ ...p, role: "admin" });
      await startSession(id);
      log({ actor: "user", userId: id, kind: "team", text: "открывает панель команды" });
      return NextResponse.json({ ok: true });
    }
    if (action === "invite") {
      const p = person(b);
      if (one("SELECT 1 FROM users WHERE email=?", p.email)) throw new Oops("Такая почта уже есть в команде");
      const used = run("UPDATE invites SET used_at=? WHERE token=? AND used_at IS NULL AND expires_at>?", Date.now(), sha(String(b.token ?? "")), Date.now());
      if (!used) throw new Oops("Приглашение уже использовано или истекло. Попросите новое.", 403);
      const id = await createUser({ ...p, role: "member" });
      await startSession(id);
      log({ actor: "user", userId: id, kind: "team", text: "теперь в команде" });
      return NextResponse.json({ ok: true });
    }
    throw new Oops("Неизвестное действие", 404);
  } catch (e) { return fail(e); }
}
