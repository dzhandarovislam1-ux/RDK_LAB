import { randomBytes } from "node:crypto";
import { admin, api, body, Oops, optId } from "@/lib/api";
import { sha } from "@/lib/auth";
import { kick, publish } from "@/lib/bus";
import { insert, one, run, setSetting } from "@/lib/db";

export const POST = api(async ({ user }) => {
  admin(user);
  const token = randomBytes(24).toString("base64url");
  insert("invites", { token: sha(token), created_by: user.id, expires_at: Date.now() + 3 * 86_400_000 });
  return { path: `/invite/${token}` };
});
/** Лимиты расходов в долларах. */
export const PATCH = api(async ({ req, user }) => {
  admin(user);
  const b = await body(req);
  for (const [key, max] of [["month", 10_000], ["run", 100], ["user", 10_000]] as const) {
    const v = Number(String(b[key] ?? "").replace(",", "."));
    if (!Number.isFinite(v) || v < 0 || v > max) throw new Oops("Лимит должен быть числом от 0 до " + max);
    setSetting("budget." + key, String(v));
  }
  publish({ t: "refresh" });
});
export const DELETE = api(async ({ req, user }) => {
  admin(user);
  const id = optId((await body(req)).id);
  if (!id || id === user.id) throw new Oops("Себя закрыть нельзя");
  if (one("SELECT 1 FROM users WHERE id=? AND role='admin'", id)) throw new Oops("Администратора закрыть нельзя");
  run("UPDATE users SET active=0 WHERE id=?", id);
  run("DELETE FROM sessions WHERE user_id=?", id);
  kick(id);
  publish({ t: "refresh" });
});
