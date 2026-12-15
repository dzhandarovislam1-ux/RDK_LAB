"use client";

export function toast(text: string, kind: "ok" | "bad" = "bad") {
  window.dispatchEvent(new CustomEvent("rdk-toast", { detail: { text, kind } }));
}
/** Запрос к серверу панели. Ошибку показывает сам и возвращает null. */
export async function call<T = { ok: true }>(method: string, url: string, body?: unknown): Promise<T | null> {
  try {
    const form = body instanceof FormData;
    const res = await fetch(url, { method, body: form ? body : body === undefined ? undefined : JSON.stringify(body), headers: form || body === undefined ? undefined : { "Content-Type": "application/json" } });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data as T;
    if (res.status === 401 && !url.startsWith("/api/auth")) location.assign("/login");
    toast(data.error ?? "Что-то пошло не так. Попробуйте ещё раз.");
  } catch { toast("Нет связи с панелью. Проверьте интернет."); }
  return null;
}
export const usd = (micro: number) => {
  const v = micro / 1e6;
  return "$" + (v === 0 ? "0" : v < 0.01 ? "<0.01" : v.toFixed(2));
};
export const num = (n: number) => n.toLocaleString("ru-RU");
export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100, b = a % 10;
  return `${num(n)} ${a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many}`;
}
export function span(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} с`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} мин ${s % 60 ? `${s % 60} с` : ""}`.trim() : `${Math.floor(m / 60)} ч ${m % 60} мин`;
}
