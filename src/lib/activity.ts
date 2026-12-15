import { insert, newId, one } from "./db.ts";
import { publish } from "./bus.ts";
import type { Activity } from "./types.ts";

export function log(o: { actor: "user" | "ai"; userId: string | null; kind: string; text: string; projectId?: string | null; runId?: string | null }) {
  const u = o.userId ? one<{ name: string; color: string }>("SELECT name,color FROM users WHERE id=?", o.userId) : undefined;
  const item: Activity = { id: newId(), actor: o.actor, name: o.actor === "ai" ? "Claude" : u?.name ?? "Кто-то", color: o.actor === "ai" ? "#4fe3f0" : u?.color ?? "#9aa7cf",
    kind: o.kind, text: o.text, projectId: o.projectId ?? null, runId: o.runId ?? null, createdAt: Date.now() };
  insert("activity", { id: item.id, actor: o.actor, user_id: o.userId, kind: o.kind, text: o.text, project_id: item.projectId, run_id: item.runId, created_at: item.createdAt });
  publish({ t: "activity", item });
}
