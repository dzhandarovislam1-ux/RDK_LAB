"use client";
import { CircleCheck, Sparkles, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export function Avatar({ name, color, size = 32, on }: { name: string; color: string; size?: number; on?: boolean }) {
  return <span className={"avatar" + (on ? " on" : "")} style={{ "--c": color, width: size, height: size, fontSize: size * 0.42 } as React.CSSProperties} title={name}>{name === "Claude" ? <Sparkles /> : [...name][0]?.toUpperCase()}</span>;
}
/** Время по часам человека. До загрузки страницы пусто: часы сервера могут быть в другом поясе. */
export function Time({ at, full }: { at: number; full?: boolean }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const show = () => {
      const d = new Date(at), min = Math.floor((Date.now() - at) / 60_000);
      const clock = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
      const today = d.toDateString() === new Date().toDateString();
      if (full) setText(`${d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}, ${clock}`);
      else setText(min < 1 ? "сейчас" : min < 60 ? `${min} мин назад` : today ? clock : d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }));
    };
    show();
    const t = setInterval(show, 30_000);
    return () => clearInterval(t);
  }, [at, full]);
  return <time dateTime={new Date(at).toISOString()}>{text}</time>;
}
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className="modal" aria-label={title} onClose={onClose} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {open && <div className="modal-in"><header><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть"><X /></button></header>{children}</div>}
    </dialog>
  );
}
export function Toasts() {
  const [list, setList] = useState<{ id: number; text: string; kind: string }[]>([]);
  useEffect(() => {
    let n = 0;
    const add = (e: Event) => {
      const id = ++n, d = (e as CustomEvent).detail;
      setList((l) => [...l.slice(-2), { id, ...d }]);
      setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), d.kind === "ok" ? 3500 : 7000);
    };
    window.addEventListener("rdk-toast", add);
    return () => window.removeEventListener("rdk-toast", add);
  }, []);
  return <div className="toasts" role="status">{list.map((t) => <div key={t.id} className={"toast " + t.kind}>{t.kind === "ok" ? <CircleCheck /> : <TriangleAlert />}{t.text}</div>)}</div>;
}
export function Ring({ value, label, sub }: { value: number; label: string; sub: string }) {
  const r = 84, len = 2 * Math.PI * r, v = Math.min(1, Math.max(0, value));
  return (
    <div className="ring">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs><linearGradient id="ring" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4fe3f0" /><stop offset=".5" stopColor="#3d7bff" /><stop offset="1" stopColor="#a57bff" /></linearGradient></defs>
        <circle cx="100" cy="100" r={r} className="ring-track" />
        {v > 0 && <circle cx="100" cy="100" r={r} className="ring-value" stroke="url(#ring)" strokeDasharray={`${Math.max(v * len, 1)} ${len}`} transform="rotate(-90 100 100)" />}
      </svg>
      <p><strong>{label}</strong><span>{sub}</span></p>
    </div>
  );
}
export function Bars({ values, title }: { values: number[]; title: string }) {
  const max = Math.max(...values, 1);
  return <div className="bars" role="img" aria-label={`${title} за 7 дней: ${values.join(", ")}`}>{values.map((v, i) => <i key={i} className={v ? "" : "zero"} style={{ height: `${v ? 14 + (v / max) * 86 : 6}%` }} />)}</div>;
}
export const STATUS: Record<string, string> = { running: "В работе", done: "Готово", failed: "Ошибка", cancelled: "Остановлено", interrupted: "Прервано" };
export const Status = ({ s }: { s: string }) => <span className={"status " + s}><i />{STATUS[s] ?? s}</span>;
