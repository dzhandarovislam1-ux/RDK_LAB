"use client";
import { Bot, Check, Plus, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { call, toast, usd } from "@/lib/client";
import type { Member, Project, Run, Task, TaskStatus } from "@/lib/types";
import { SiteCard } from "./home";
import { useLive } from "./live";
import { Stage } from "./stage";
import { Avatar, Modal, Status, Time } from "./ui";

export function Projects({ projects, github }: { projects: Project[]; github: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const list = projects.filter((p) => `${p.name} ${p.client}`.toLowerCase().includes(q.trim().toLowerCase()));
  const create = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const r = await call<{ project: Project }>("POST", "/api/projects", Object.fromEntries(new FormData(e.currentTarget)));
    if (r) router.push(`/projects/${r.project.id}`); else setBusy(false);
  };
  return (
    <>
      <header className="page-head">
        <h1>Проекты</h1>
        <div className="actions">
          {projects.length > 4 && <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти проект" aria-label="Найти проект" />}
          <button type="button" className="btn" onClick={() => setOpen(true)}><Plus />Новый проект</button>
        </div>
      </header>
      {list.length === 0 ? <div className="card empty-card"><p className="empty">{q ? "Ничего не нашлось." : "Проектов пока нет. Создайте пустой или подключите готовый репозиторий с GitHub."}</p></div>
        : <div className="sites big">{list.map((p) => <SiteCard key={p.id} p={p} />)}</div>}
      <Modal open={open} onClose={() => setOpen(false)} title="Новый проект">
        <form className="stack" onSubmit={(e) => void create(e)}>
          <label className="field">Название<input name="name" required maxLength={80} autoFocus /></label>
          <label className="field">Клиент<input name="client" maxLength={80} /></label>
          <label className="field">Что должен помнить Claude<textarea name="description" rows={4} maxLength={2000} placeholder="Чем занимается клиент, стиль, пожелания" /></label>
          <label className="field">Репозиторий GitHub, если уже есть<input name="repo" placeholder="владелец/название" /><small>{github ? "Панель скопирует его себе. В GitHub ничего не изменится." : "Без токена GitHub откроются только публичные репозитории."}</small></label>
          <button className="btn" disabled={busy}>{busy ? "Создаю" : "Создать проект"}</button>
        </form>
      </Modal>
    </>
  );
}

export function Studio({ runs, selected }: { runs: Run[]; selected: string | null }) {
  const [list, setList] = useState(runs);
  useEffect(() => setList(runs), [runs]);
  useLive((e) => { if (e.t === "run") setList((l) => (l.some((r) => r.id === e.run.id) ? l.map((r) => (r.id === e.run.id ? e.run : r)) : [e.run, ...l])); });
  const id = selected ?? (list.find((r) => r.status === "running") ?? list[0])?.id;
  return (
    <div className="studio">
      <header className="page-head"><div><h1>Студия</h1><p className="muted">Как Claude работает, шаг за шагом</p></div></header>
      {!id ? <div className="card empty-card"><p className="empty">Здесь будет видно, как Claude пишет код и собирает сайты. Дайте первую задачу на главной.</p><Link href="/" className="btn">На главную</Link></div> : (
        <>
          <nav className="run-strip" aria-label="Работы">{list.map((r) => (
            <Link key={r.id} href={`/studio?run=${r.id}`} scroll={false} aria-current={r.id === id ? "page" : undefined}>
              <strong>{r.projectName}</strong><small>{r.prompt}</small><span><Status s={r.status} /><Time at={r.startedAt} /></span>
            </Link>
          ))}</nav>
          <div className="card studio-card"><Stage key={id} runId={id} withPreview /></div>
        </>
      )}
    </div>
  );
}

const COLS: [TaskStatus, string, string][] = [["todo", "К выполнению", "Новые задачи появятся здесь."], ["doing", "В работе", "Никто ничего не делает прямо сейчас."], ["done", "Готово", "Закрытые за последние 30 дней."]];

export function Tasks({ tasks, projects, members }: { tasks: Task[]; projects: Project[]; members: Member[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [give, setGive] = useState<Task | null>(null);
  useEffect(() => { if (location.search.includes("new")) form.current?.querySelector("input")?.focus(); }, []);
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = e.currentTarget;
    if (await call("POST", "/api/tasks", Object.fromEntries(new FormData(f)))) f.reset();
  };
  const set = (t: Task, body: object) => void call("PATCH", `/api/tasks/${t.id}`, body);
  const start = async (t: Task, projectId: string) => {
    const r = await call<{ run: Run }>("POST", "/api/runs", { projectId, prompt: t.title, model: "main", taskId: t.id });
    if (r) { toast("Claude взял задачу", "ok"); router.push(`/studio?run=${r.run.id}`); }
  };
  return (
    <>
      <header className="page-head"><h1>Задачи</h1></header>
      <form ref={form} className="card task-add" onSubmit={(e) => void add(e)}>
        <input name="title" required maxLength={300} placeholder="Что нужно сделать" aria-label="Что нужно сделать" />
        <label className="select"><span className="sr">Проект</span><select name="projectId" defaultValue=""><option value="">Без проекта</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="select"><span className="sr">Кому</span><select name="assigneeId" defaultValue=""><option value="">Никому</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <button className="btn"><Plus />Добавить</button>
      </form>
      <div className="board">
        {COLS.map(([status, title, empty]) => {
          const list = tasks.filter((t) => t.status === status);
          return (
            <section key={status} className="card" aria-label={title}>
              <header className="card-head"><h2>{title}</h2><span className="muted">{list.length}</span></header>
              {list.length === 0 && <p className="empty">{empty}</p>}
              <ul>{list.map((t) => {
                const claude = t.ai && t.status === "doing";
                return (
                  <li key={t.id} className="task">
                    <p>{t.title}</p>
                    <small className="muted">{t.projectName ?? "Без проекта"}</small>
                    <div className="task-bar">
                      {claude ? <Link href={`/studio?run=${t.runId}`} className="who"><Avatar name="Claude" color="#4fe3f0" size={26} on />Смотреть</Link> : (
                        <label className="who"><Avatar name={t.assignee ?? "?"} color={t.ai ? "#4fe3f0" : t.assigneeColor ?? "#7482ad"} size={26} />
                          <select aria-label="Исполнитель" value={t.ai ? "ai" : t.assigneeId ?? ""} onChange={(e) => set(t, { assigneeId: e.target.value })}>{t.ai && <option value="ai" disabled>Claude</option>}<option value="">Никому</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                        </label>
                      )}
                      <span className="grow" />
                      {!claude && <>
                        {status !== "done" && <button type="button" className="icon-btn" title="Поручить Claude" aria-label="Поручить Claude" onClick={() => (t.projectId ? void start(t, t.projectId) : setGive(t))}><Bot /></button>}
                        {status === "todo" && <button type="button" className="btn ghost small" onClick={() => set(t, { status: "doing" })}>Начать</button>}
                        {status === "doing" && <button type="button" className="btn ghost small" onClick={() => set(t, { status: "done" })}><Check />Готово</button>}
                        {status === "done" && <button type="button" className="icon-btn" title="Вернуть в работу" aria-label="Вернуть в работу" onClick={() => set(t, { status: "todo" })}><RotateCcw /></button>}
                        <button type="button" className="icon-btn" title="Удалить" aria-label={`Удалить задачу ${t.title}`} onClick={() => { if (confirm(`Удалить задачу «${t.title}»?`)) void call("DELETE", `/api/tasks/${t.id}`); }}><Trash2 /></button>
                      </>}
                    </div>
                  </li>
                );
              })}</ul>
            </section>
          );
        })}
      </div>
      <Modal open={!!give} onClose={() => setGive(null)} title="В каком проекте работать Claude?">
        {projects.length === 0 ? <p className="empty">Сначала создайте проект.</p> : <div className="stack">{projects.map((p) => <button key={p.id} type="button" className="btn ghost" onClick={() => void start(give!, p.id)}>{p.name}<span className="muted">{usd(p.spent)}</span></button>)}</div>}
      </Modal>
    </>
  );
}
