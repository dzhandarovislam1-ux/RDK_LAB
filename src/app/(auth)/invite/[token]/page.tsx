import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";
import { sha } from "@/lib/auth";
import { one } from "@/lib/db";

export const metadata: Metadata = { title: "Приглашение" };
export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ok = one("SELECT 1 FROM invites WHERE token=? AND used_at IS NULL AND expires_at>?", sha(token), Date.now());
  if (!ok) return <main className="auth"><div className="card auth-card"><h1>Приглашение не действует</h1><p className="muted">Его уже использовали, или прошло больше трёх дней. Попросите администратора прислать новое.</p></div></main>;
  return <AuthForm kind="invite" token={token} />;
}
