import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { api, Oops, optId } from "@/lib/api";
import { publish } from "@/lib/bus";
import { DATA, one, run } from "@/lib/db";

export const GET = api<{ id: string }>(async ({ params }) => {
  const d = one<{ mime: string }>("SELECT mime FROM designs WHERE id=?", params.id);
  if (!d) throw new Oops("Картинка не найдена", 404);
  return new Response(new Uint8Array(await readFile(path.join(DATA, "designs", params.id))), {
    headers: { "Content-Type": d.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
  });
});
export const DELETE = api<{ id: string }>(async ({ params }) => {
  const id = optId(params.id);
  if (!id || !run("DELETE FROM designs WHERE id=?", id)) throw new Oops("Картинка не найдена", 404);
  await unlink(path.join(DATA, "designs", id)).catch(() => {});
  publish({ t: "refresh" });
});
