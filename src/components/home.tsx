"use client";
import { ArrowRight, Check, Clock, Code2, Hammer, ListChecks, Plus, Sparkles, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { num, plural, usd } from "@/lib/client";
import type { Activity, Budget, Design, Project, Run, Task, User } from "@/lib/types";
import { Composer } from "./composer";
import { useLive } from "./live";
import { Orb, Robot } from "./orb";
import { Avatar, Bars, Ring, Status, Time } from "./ui";

interface Props {
  user: User; projects: Project[]; runs: Run[]; tasks: Task[]; designs: Design[]; activity: Activity[]; budget: Budget;
  week: { runs: number[]; work: number[]; lines: number[]; tasks: number[] };
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const hours = (ms: number) => { const m = Math.round(ms / 60_000); return m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : ms > 0 && m === 0 ? "<1 мин" : `${m} мин`; };

export function Home({ user, projects, runs, tasks, designs, activity, budget, week }: Props) {
  const [hello, setHello] = useState("Здравствуйте,");
  useEffect(() => { const h = new Date().getHours(); setHello(h < 5 ? "Доброй ночи," : h < 12 ? "Доброе утро," : h < 18 ? "Добрый день," : "Добрый вечер,"); }, []);
  // Прогресс приходит сразу, список работ с сервера обновится чуть позже.
  const [fresh, setFresh] = useState<Run | null>(null);
  useLive((e) => { if (e.t === "run") setFresh(e.run); });
  const known = fresh ? [fresh, ...runs.filter((r) => r.id !== fresh.id)] : runs;
  const now = known.find((r) => r.status === "running");
  const last = known.find((r) => r.status === "done" && r.summary);
  const [tab, setTab] = useState<"open" | "done">("open");
  const shown = tasks.filter((t) => (tab === "done" ? t.status === "done" : t.status !== "done"));
  const done = now?.plan.filter((p) => p.status === "done").length ?? 0;
  const sites = projects.filter((p) => p.hasPreview).slice(0, 4);

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-text">
          <p className="hello">{hello}</p>
          <h1>{user.name}<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 0c2 14 6 18 20 20-14 2-18 6-20 20-2-14-6-18-20-20C14 18 18 14 20 0z" /></svg></h1>
          <Composer designs={designs} projects={projects} />
        </div>
        <div className="hero-orb">
          <Orb active={!!now} />
          {now ? (
            <Link href={`/studio?run=${now.id}`} className="card focus">
              <span><Target />Claude работает<ArrowRight /></span>
              <p>{now.plan.find((p) => p.status === "doing")?.title ?? now.projectName}</p>
              <div className="meter"><i style={{ width: `${now.plan.length ? (done / now.plan.length) * 100 : 4}%` }} /></div>
              <small>{now.plan.length ? `${done} из ${now.plan.length}` : "Начинает"}</small>
            </Link>
          ) : <p className="focus-free"><i />Claude свободен</p>}
        </div>
      </section>

      <section className="stats" aria-label="За 7 дней">
        {([[Hammer, num(sum(week.runs)), "Работ выполнено", week.runs], [Clock, hours(sum(week.work)), "Время Claude", week.work], [Code2, num(sum(week.lines)), "Строк кода", week.lines], [ListChecks, num(sum(week.tasks)), "Задач закрыто", week.tasks]] as const).map(([Icon, value, label, series]) => (
          <div key={label} className="card stat"><span className="stat-icon"><Icon /></span><strong>{value}</strong><span>{label}</span><Bars values={series} title={label} /></div>
        ))}
      </section>

      <section className="card home-tasks">
        <header className="card-head"><h2>Задачи</h2><Link href="/tasks">Все задачи</Link><Link href="/tasks?new" className="round" aria-label="Новая задача"><Plus /></Link></header>
        <div className="switch" role="group" aria-label="Какие задачи"><button type="button" aria-pressed={tab === "open"} onClick={() => setTab("open")}>Сейчас</button><button type="button" aria-pressed={tab === "done"} onClick={() => setTab("done")}>Готово</button></div>
        {shown.length === 0 ? <p className="empty">{tab === "open" ? "Открытых задач нет. Добавьте первую и поручите её коллеге или Claude." : "Закрытые задачи появятся здесь."}</p> : (
          <ul className="rows">{shown.slice(0, 5).map((t) => (
            <li key={t.id}>
              <span className={"tick " + t.status}>{t.status === "done" && <Check />}</span>
              <span className="row-main"><strong>{t.title}</strong><small>{[t.projectName, t.status === "doing" ? "в работе" : null].filter(Boolean).join(", ") || "Без проекта"}</small></span>
              {t.assignee && <Avatar name={t.assignee} color={t.ai ? "#4fe3f0" : t.assigneeColor ?? "#9aa7cf"} size={30} />}
            </li>
          ))}</ul>
        )}
      </section>

      <section className="card home-budget">
        <header className="card-head"><Wallet /><h2>Расход на ИИ</h2></header>
        <Ring value={budget.limit ? budget.spent / budget.limit : 0} label={usd(budget.spent)} sub={`из ${usd(budget.limit)} в месяц`} />
        {budget.byModel.length > 0 ? <ul className="legend">{budget.byModel.map((m) => <li key={m.label}><span>{m.label}</span><b>{usd(m.cost)}</b></li>)}</ul> : <p className="muted center">В этом месяце ещё не тратили</p>}
      </section>

      <section className="card ask-card">
        <Robot />
        <div>
          <header><div><h2>Claude</h2><p className="muted">Общий помощник команды</p></div><Link href="/chat" className="btn glow"><Sparkles />Спросить</Link></header>
          {last
            ? <Link href={`/studio?run=${last.id}`} className="bubble"><p>{last.summary}</p><small>{last.projectName}, <Time at={last.finishedAt ?? last.startedAt} /></small><ArrowRight /></Link>
            : <p className="bubble">Опишите сайт сверху, и я начну. Каждое действие вся команда увидит в Студии.</p>}
        </div>
      </section>

      <section className="card home-feed">
        <header className="card-head"><h2>Что происходит</h2></header>
        <ul className="feed">{activity.slice(0, 7).map((a) => {
          const body = <><Avatar name={a.name} color={a.color} size={28} /><p><strong>{a.name}</strong> {a.text}</p><Time at={a.createdAt} /></>;
          const href = a.runId ? `/studio?run=${a.runId}` : a.projectId ? `/projects/${a.projectId}` : null;
          return <li key={a.id}>{href ? <Link href={href}>{body}</Link> : <div>{body}</div>}</li>;
        })}</ul>
      </section>

      <section className="card home-sites">
        <header className="card-head"><h2>Сайты</h2><Link href="/projects">{plural(projects.length, "проект", "проекта", "проектов")}</Link></header>
        {sites.length === 0 ? <p className="empty">Готовые сайты появятся здесь с живым предпросмотром.</p> : <div className="sites">{sites.map((p) => <SiteCard key={p.id} p={p} />)}</div>}
      </section>
    </div>
  );
}

export function SiteCard({ p, run }: { p: Project; run?: Run }) {
  return (
    <Link href={`/projects/${p.id}`} className="site">
      <span className="site-shot">{p.hasPreview ? <iframe src={`/p/${p.previewToken}/`} title="" tabIndex={-1} aria-hidden="true" loading="lazy" sandbox="allow-scripts" /> : <i>{[...p.name][0]?.toUpperCase()}</i>}</span>
      <strong>{p.name}</strong>
      <small>{run ? <Status s={run.status} /> : <>{p.client ? p.client + ", " : ""}<Time at={p.updatedAt} /></>}</small>
    </Link>
  );
}
