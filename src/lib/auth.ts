import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { insert, newId, one, run } from "./db.ts";
import type { User } from "./types.ts";

const scrypt = promisify(scryptCb) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const COOKIE = "rdk_session";
const DAY = 86_400_000;
const COLORS = ["#4fe3f0", "#a07bff", "#ff8fb8", "#ffc46b", "#6ee7a8", "#7aa8ff"];

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");

async function hash(password: string) {
  const salt = randomBytes(16);
  return salt.toString("hex") + ":" + (await scrypt(password, salt, 64)).toString("hex");
}
export async function verify(password: string, stored: string) {
  const [salt, key] = stored.split(":");
  const got = await scrypt(password, Buffer.from(salt!, "hex"), 64);
  return timingSafeEqual(got, Buffer.from(key!, "hex"));
}
/** Заглушка: проверка несуществующей почты занимает столько же времени, сколько и настоящей. */
export const DUMMY = "00".repeat(16) + ":" + "00".repeat(64);

export const hasUsers = () => !!one("SELECT 1 FROM users LIMIT 1");

export async function createUser(o: { name: string; email: string; password: string; role: "admin" | "member" }) {
  const id = newId();
  const password = await hash(o.password);
  const count = Number(one<{ n: number }>("SELECT COUNT(*) n FROM users")!.n);
  insert("users", { id, email: o.email, name: o.name, color: COLORS[count % COLORS.length]!, role: o.role, password, created_at: Date.now() });
  return id;
}

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  run("DELETE FROM sessions WHERE expires_at<?", Date.now());
  insert("sessions", { token: sha(token), user_id: userId, expires_at: Date.now() + 30 * DAY });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 86_400,
    secure: process.env.NODE_ENV === "production" && !process.env.APP_URL?.startsWith("http://"),
  });
}
export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) run("DELETE FROM sessions WHERE token=?", sha(token));
  jar.delete(COOKIE);
}
export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const u = one<User>(`SELECT u.id,u.name,u.email,u.role,u.color FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token=? AND s.expires_at>? AND u.active=1`, sha(token), Date.now());
  return u ? { ...u } : null;
}
