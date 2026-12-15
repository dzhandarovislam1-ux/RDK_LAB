"use client";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { LiveEvent } from "@/lib/types";

type Handler = (e: LiveEvent) => void;
interface Ctx { on: (h: Handler) => () => void; online: { id: string; path: string }[]; connected: boolean; epoch: number }
const LiveCtx = createContext<Ctx>({ on: () => () => {}, online: [], connected: true, epoch: 0 });

export function LiveProvider({ children }: { children: ReactNode }) {
  const router = useRouter(), path = usePathname();
  const handlers = useRef(new Set<Handler>());
  const [online, setOnline] = useState<Ctx["online"]>([]);
  const [connected, setConnected] = useState(true);
  /** Растёт при каждом переподключении: компоненты заново берут то, что пропустили. */
  const [epoch, setEpoch] = useState(0);
  const pathRef = useRef(path);

  const tell = (p: string) => void fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: p }) }).catch(() => {});

  useEffect(() => {
    const es = new EventSource("/api/stream");
    let opened = false, timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => router.refresh(), 250); };
    es.onopen = () => { setConnected(true); tell(pathRef.current); if (opened) { setEpoch((n) => n + 1); refresh(); } opened = true; };
    es.onerror = () => setConnected(false);
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as LiveEvent;
      if (e.t === "presence") setOnline(e.online);
      if (e.t === "refresh" || e.t === "activity") refresh();
      for (const h of handlers.current) h(e);
    };
    return () => { clearTimeout(timer); es.close(); };
  }, [router]);

  useEffect(() => { pathRef.current = path; tell(path); }, [path]);

  const on = useRef((h: Handler) => { handlers.current.add(h); return () => void handlers.current.delete(h); }).current;
  return <LiveCtx value={{ on, online, connected, epoch }}>{children}</LiveCtx>;
}
export const useLiveState = () => useContext(LiveCtx);
export function useLive(handler: Handler) {
  const { on } = useContext(LiveCtx);
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });
  useEffect(() => on((e) => ref.current(e)), [on]);
}
