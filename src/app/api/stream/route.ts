import { api } from "@/lib/api";
import { connect } from "@/lib/bus";
import { run } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Живой поток событий: одна открытая вкладка держит одно соединение. */
export const GET = api(({ req, user }) => {
  const enc = new TextEncoder();
  let off = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      let beat: NodeJS.Timeout;
      const close = () => { clearInterval(beat); off(); try { ctrl.close(); } catch { /* уже закрыто */ } };
      const write = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch { close(); } };
      const seen = () => run("UPDATE users SET last_seen=? WHERE id=?", Date.now(), user.id);
      beat = setInterval(() => { write(": beat\n\n"); seen(); }, 25_000);
      seen();
      write("retry: 2000\n\n");
      off = connect({ userId: user.id, path: "/", send: (e) => write(`data: ${JSON.stringify(e)}\n\n`), close });
      req.signal.addEventListener("abort", close);
    },
    cancel() { off(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
});
