"use client";
import { useState, type FormEvent } from "react";
import { call } from "@/lib/client";
import { Orb } from "./orb";
import { Toasts } from "./ui";

const COPY = {
  login: { title: "С возвращением", text: "Войдите, чтобы продолжить работу с командой.", button: "Войти" },
  setup: { title: "Первый вход", text: "Создайте аккаунт администратора. Остальных вы пригласите сами.", button: "Открыть панель" },
  invite: { title: "Вас ждут в команде", text: "Заполните три поля, и вы внутри.", button: "Присоединиться" },
};
export function AuthForm({ kind, token, needCode }: { kind: keyof typeof COPY; token?: string; needCode?: boolean }) {
  const [busy, setBusy] = useState(false);
  const c = COPY[kind];
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const r = await call("POST", `/api/auth/${kind}`, { ...Object.fromEntries(new FormData(e.currentTarget)), token });
    if (r) location.assign("/"); else setBusy(false);
  };
  return (
    <main className="auth">
      <div className="auth-orb"><Orb active={busy} /></div>
      <form className="card auth-card stack" onSubmit={(e) => void submit(e)}>
        <p className="brand">RDK LAB</p>
        <div><h1>{c.title}</h1><p className="muted">{c.text}</p></div>
        {kind !== "login" && <label className="field">Имя<input name="name" autoComplete="given-name" required maxLength={40} /></label>}
        <label className="field">Почта<input name="email" type="email" autoComplete="email" required /></label>
        <label className="field">Пароль<input name="password" type="password" autoComplete={kind === "login" ? "current-password" : "new-password"} required minLength={kind === "login" ? undefined : 10} />{kind !== "login" && <small>Не короче 10 символов</small>}</label>
        {needCode && <label className="field">Код первого входа<input name="code" required autoComplete="off" /><small>SETUP_CODE из файла .env.local на сервере</small></label>}
        <button className="btn" disabled={busy}>{c.button}</button>
      </form>
      <Toasts />
    </main>
  );
}
