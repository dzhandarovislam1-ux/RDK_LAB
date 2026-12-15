"use client";
import { Copy, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { call, toast, usd } from "@/lib/client";
import type { Budget, Member, User } from "@/lib/types";
import { useLiveState } from "./live";
import { Avatar, Modal, Ring, Time } from "./ui";

export function Team({ user, members, budget, claude, github }: { user: User; members: Member[]; budget: Budget; claude: boolean; github: boolean }) {
  const { online } = useLiveState();
  const [link, setLink] = useState<string | null>(null);
  const [drop, setDrop] = useState<Member | null>(null);
  const admin = user.role === "admin";
  const invite = async () => { const r = await call<{ path: string }>("POST", "/api/team"); if (r) setLink(location.origin + r.path); };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await call("PATCH", "/api/team", Object.fromEntries(new FormData(e.currentTarget)))) toast("Лимиты сохранены", "ok");
  };
  const dollars = (v: number) => String(v / 1e6);
  return (
    <>
      <header className="page-head"><h1>Команда</h1>{admin && <button type="button" className="btn" onClick={() => void invite()}><UserPlus />Пригласить</button>}</header>
      <div className="team">
        <section className="card people">
          <header className="card-head"><h2>Люди</h2></header>
          <ul className="rows">{members.map((m) => {
            const on = online.some((o) => o.id === m.id);
            return (
              <li key={m.id}>
                <Avatar name={m.name} color={m.color} size={42} on={on} />
                <span className="row-main"><strong>{m.name}{m.role === "admin" && <em>администратор</em>}</strong><small>{on ? "в сети" : m.lastSeen ? <>последний раз: <Time at={m.lastSeen} /></> : "ещё не в сети"}</small></span>
                <span className="spent"><b>{usd(m.spent)}</b><small>за месяц</small></span>
                {admin && m.role !== "admin" && <button type="button" className="btn ghost small" onClick={() => setDrop(m)}>Закрыть доступ</button>}
              </li>
            );
          })}</ul>
        </section>
        <section className="card">
          <header className="card-head"><h2>Расход на ИИ</h2></header>
          <Ring value={budget.limit ? budget.spent / budget.limit : 0} label={usd(budget.spent)} sub={`из ${usd(budget.limit)} в месяц`} />
        </section>
        <section className="card">
          <header className="card-head"><h2>Лимиты, в долларах</h2></header>
          <form className="stack" onSubmit={(e) => void save(e)} key={`${budget.limit}-${budget.perRun}-${budget.perUser}`}>
            <label className="field">На всю команду в месяц<input name="month" inputMode="decimal" defaultValue={dollars(budget.limit)} disabled={!admin} required /></label>
            <label className="field">На одну задачу<input name="run" inputMode="decimal" defaultValue={dollars(budget.perRun)} disabled={!admin} required /></label>
            <label className="field">На человека в месяц<input name="user" inputMode="decimal" defaultValue={dollars(budget.perUser)} disabled={!admin} required /></label>
            <p className="muted">0 в двух последних полях означает «без лимита». На границе Claude остановится сам, а сделанное сохранится.</p>
            {admin && <button className="btn">Сохранить</button>}
          </form>
        </section>
        <section className="card">
          <header className="card-head"><h2>Подключения</h2></header>
          <ul className="links">
            <li><i className={claude ? "on" : ""} /><div><strong>Claude</strong><p>{claude ? "Ключ найден, работает настоящий ИИ." : "Впишите ANTHROPIC_API_KEY в файл .env.local и перезапустите панель. Сейчас работает демо."}</p></div></li>
            <li><i className={github ? "on" : ""} /><div><strong>GitHub</strong><p>{github ? "Токен найден." : "Впишите GITHUB_TOKEN в файл .env.local, чтобы отправлять код в репозитории."}</p></div></li>
          </ul>
          <p className="muted">Ключи хранятся только на сервере. В браузер и в чат они не попадают.</p>
        </section>
      </div>
      <Modal open={!!link} onClose={() => setLink(null)} title="Приглашение готово">
        <p>Отправьте эту ссылку одному человеку. Она сработает один раз и действует три дня.</p>
        <div className="copy"><input readOnly value={link ?? ""} aria-label="Ссылка-приглашение" onFocus={(e) => e.target.select()} /><button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(link!).then(() => toast("Скопировано", "ok"), () => toast("Выделите ссылку и скопируйте вручную"))}><Copy />Скопировать</button></div>
      </Modal>
      <Modal open={!!drop} onClose={() => setDrop(null)} title={`Закрыть доступ: ${drop?.name ?? ""}`}>
        <p>Этот человек сразу выйдет из панели на всех устройствах. Его сообщения и работы останутся.</p>
        <button type="button" className="btn danger" onClick={() => void call("DELETE", "/api/team", { id: drop!.id }).then((r) => r && setDrop(null))}>Закрыть доступ</button>
      </Modal>
    </>
  );
}
