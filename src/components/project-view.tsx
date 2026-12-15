"use client";
import { Archive, Copy, ExternalLink, FileText, GitBranch, GitPullRequest, History, Monitor, Radio, RefreshCw, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { call, plural, toast, usd } from "@/lib/client";
import type { Design, Message, Project, Run, Version } from "@/lib/types";
import { useLive } from "./live";
import { Code, Preview, Stage } from "./stage";
import { Thread } from "./thread";
import { Modal, Time } from "./ui";

interface Props { project: Project; initial: Message[]; answering: string | null; designs: Design[]; runs: Run[]; github: boolean }
type Tab = "site" | "work" | "files" | "versions" | "github";

export function ProjectView({ project, initial, answering, designs, runs, github }: Props) {
  const [active, setActive] = useState<Run | null>(runs.find((r) => r.status === "running") ?? null);
  const [runId, setRunId] = useState<string | null>(runs[0]?.id ?? null);
  const [tab, setTab] = useState<Tab>(active ? "work" : "site");
  const [mobile, setMobile] = useState<"chat" | "result">("chat");
  const [settings, setSettings] = useState(false);

  useLive((e) => {
    if (e.t !== "run" || e.run.projectId !== project.id) return;
    if (e.run.status === "running") { if (active?.id !== e.run.id) { setRunId(e.run.id); setTab("work"); } setActive(e.run); }
    else { setActive(null); if (e.run.status === "done") setTab((t) => (t === "work" ? "site" : t)); }
  });

  const copy = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/p/${project.previewToken}/`); toast("Ссылка на предпросмотр скопирована", "ok"); }
    catch { toast("Не удалось скопировать. Откройте предпросмотр в новой вкладке и скопируйте адрес."); }
  };
  const tabs: [Tab, string, typeof Monitor][] = [["site", "Сайт", Monitor], ["work", "Работа ИИ", Radio], ["files", "Файлы", FileText], ["versions", "Версии", History], ["github", "GitHub", GitBranch]];

  return (
    <div className={"project " + mobile}>
      <header className="page-head">
        <div>
          <h1>{project.name}</h1>
          <p className="muted">{[project.client, plural(project.runs, "работа", "работы", "работ"), usd(project.spent)].filter(Boolean).join(", ")}</p>
        </div>
        <div className="actions">
          {project.liveUrl && <a className="btn ghost" href={project.liveUrl} target="_blank" rel="noreferrer"><ExternalLink />Рабочий сайт</a>}
          <button type="button" className="btn ghost" onClick={() => void copy()}><Copy />Ссылка для просмотра</button>
          <button type="button" className="icon-btn" onClick={() => setSettings(true)} aria-label="Настройки проекта"><Settings /></button>
        </div>
      </header>
      <div className="switch mobile-only" role="group" aria-label="Что показать">
        <button type="button" aria-pressed={mobile === "chat"} onClick={() => setMobile("chat")}>Чат</button>
        <button type="button" aria-pressed={mobile === "result"} onClick={() => setMobile("result")}>Результат</button>
      </div>
      <div className="project-grid">
        <section className="card project-chat" aria-label="Переписка">
          <Thread projectId={project.id} initial={initial} answering={answering} designs={designs} activeRun={active}
            onRun={(r) => { setActive(r); setRunId(r.id); setTab("work"); setMobile("result"); }} onOpenRun={(id) => { setRunId(id); setTab("work"); setMobile("result"); }} />
        </section>
        <section className="card project-result" aria-label="Результат">
          <div className="tabs" role="tablist">
            {tabs.map(([k, label, Icon]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}><Icon /><span>{label}</span>{k === "work" && active && <i className="dot" />}</button>)}
          </div>
          <div className="tab-body" role="tabpanel">
            {tab === "site" && (project.repo && !project.hasPreview
              ? <p className="empty">Этот проект нужно собирать, а сборку панель пока не умеет. Изменения видно во вкладках «Файлы» и «Работа ИИ».</p>
              : <Preview token={project.previewToken} version={project.updatedAt} empty={!project.hasPreview} />)}
            {tab === "work" && (runId ? <Stage runId={runId} /> : <p className="empty">Claude ещё ничего не делал в этом проекте.</p>)}
            {tab === "files" && <Files project={project} />}
            {tab === "versions" && <Versions project={project} locked={!!active} />}
            {tab === "github" && <GitHub project={project} connected={github} locked={!!active} title={runs.find((r) => r.status === "done")?.prompt ?? project.name} pr={runs.find((r) => r.prUrl)?.prUrl ?? null} />}
          </div>
        </section>
      </div>
      <Modal open={settings} onClose={() => setSettings(false)} title="Настройки проекта"><ProjectSettings project={project} onDone={() => setSettings(false)} /></Modal>
    </div>
  );
}

function useDetails(p: Project) {
  const [d, set] = useState<{ files: { path: string; size: number }[]; versions: Version[] } | null>(null);
  useEffect(() => { void call<NonNullable<typeof d>>("GET", `/api/projects/${p.id}`).then((x) => x && set(x)); }, [p.id, p.updatedAt]);
  return d;
}

function Files({ project }: { project: Project }) {
  const d = useDetails(project);
  const [path, setPath] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    let stale = false;
    void call<{ text: string }>("GET", `/api/projects/${project.id}?file=${encodeURIComponent(path)}`).then((r) => { if (!stale) setText(r?.text ?? null); });
    return () => { stale = true; };
  }, [path, project.id, project.updatedAt]);
  if (!d) return <p className="thinking pad">Читаю файлы</p>;
  if (!d.files.length) return <p className="empty">В проекте пока нет файлов.</p>;
  return (
    <div className="files">
      <ul>{d.files.map((f) => <li key={f.path}><button type="button" aria-pressed={path === f.path} onClick={() => { setText(null); setPath(f.path); }}>{f.path}</button></li>)}</ul>
      {path && text !== null ? <Code text={text} path={path} /> : <p className="empty">{path ? "" : "Выберите файл слева."}</p>}
    </div>
  );
}

function Versions({ project, locked }: { project: Project; locked: boolean }) {
  const d = useDetails(project);
  const [ask, setAsk] = useState<Version | null>(null);
  if (!d) return <p className="thinking pad">Читаю историю</p>;
  return (
    <>
      <ol className="versions">
        {d.versions.map((v, i) => (
          <li key={v.sha}><div><strong>{v.title}</strong><span className="muted"><Time at={v.at} full /></span></div>
            {i === 0 ? <span className="muted">Сейчас</span> : <button type="button" className="btn ghost small" disabled={locked} onClick={() => setAsk(v)}>Вернуть</button>}
          </li>
        ))}
      </ol>
      <Modal open={!!ask} onClose={() => setAsk(null)} title="Вернуть эту версию?">
        <p>Файлы станут такими, как в версии «{ask?.title}». Нынешняя версия останется в истории, к ней тоже можно будет вернуться.</p>
        <button type="button" className="btn" onClick={() => void call("POST", `/api/projects/${project.id}`, { action: "restore", sha: ask!.sha }).then((r) => { if (r) { toast("Версия возвращена", "ok"); setAsk(null); } })}>Вернуть версию</button>
      </Modal>
    </>
  );
}

function GitHub({ project, connected, locked, title, pr }: { project: Project; connected: boolean; locked: boolean; title: string; pr: string | null }) {
  const router = useRouter();
  const [commits, setCommits] = useState<{ sha: string; url: string; title: string; author: string; at: number }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(pr);
  useEffect(() => { if (project.repo) void call<{ commits: NonNullable<typeof commits> }>("GET", `/api/projects/${project.id}?commits`).then((r) => setCommits(r?.commits ?? [])); }, [project.id, project.repo, project.updatedAt]);
  const act = async <T,>(body: object, ok: string) => { setBusy(true); const r = await call<T>("POST", `/api/projects/${project.id}`, body); setBusy(false); if (r) { toast(ok, "ok"); router.refresh(); } return r; };

  if (!connected && !project.repo) return <div className="empty"><p>GitHub ещё не подключён.</p><p>Впишите GITHUB_TOKEN в файл .env.local и перезапустите панель. Какие права нужны токену, написано в .env.example.</p></div>;
  if (!project.repo) return (
    <form className="pad stack" onSubmit={(e) => { e.preventDefault(); void act({ action: "create-repo", name: new FormData(e.currentTarget).get("name") }, "Репозиторий создан"); }}>
      <p>У проекта пока нет репозитория. Панель создаст закрытый и отправит туда все файлы.</p>
      <label className="field">Название латиницей<input name="name" required pattern="[A-Za-z0-9._\-]+" maxLength={90} placeholder="client-site" /></label>
      <button className="btn" disabled={busy || locked}>Создать репозиторий</button>
    </form>
  );
  return (
    <div className="pad stack">
      <p>Репозиторий <a href={`https://github.com/${project.repo}`} target="_blank" rel="noreferrer">{project.repo}</a>, основная ветка {project.baseBranch}.</p>
      {connected ? <>
        <p className="muted">Pull request отправит работу отдельной веткой. В основную она попадёт, только когда кто-то из вас примет её на GitHub.</p>
        <div className="actions">
          <button type="button" className="btn" disabled={busy || locked} onClick={() => void act<{ url: string }>({ action: "pull-request", title: title.replace(/\s+/g, " ").slice(0, 110) }, "Pull request открыт").then((r) => r && setUrl(r.url))}><GitPullRequest />Открыть pull request</button>
          <button type="button" className="btn ghost" disabled={busy || locked} onClick={() => void act({ action: "sync" }, "Файлы обновлены из GitHub")}><RefreshCw />Обновить из GitHub</button>
        </div>
        {url && <p><a href={url} target="_blank" rel="noreferrer">Последний pull request</a></p>}
      </> : <p className="muted">Чтобы отправлять изменения, добавьте GITHUB_TOKEN в .env.local.</p>}
      <h3>Последние коммиты</h3>
      {commits === null ? <p className="thinking">Загружаю</p> : <ul className="commits">{commits.map((c) => <li key={c.sha}><a href={c.url} target="_blank" rel="noreferrer">{c.title}</a><span className="muted">{c.author}, <Time at={c.at} /></span></li>)}</ul>}
    </div>
  );
}

function ProjectSettings({ project, onDone }: { project: Project; onDone: () => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await call("PATCH", `/api/projects/${project.id}`, Object.fromEntries(new FormData(e.currentTarget)))) { toast("Сохранено", "ok"); onDone(); }
  };
  return (
    <form className="stack" onSubmit={(e) => void save(e)}>
      <label className="field">Название<input name="name" defaultValue={project.name} required maxLength={80} /></label>
      <label className="field">Клиент<input name="client" defaultValue={project.client} maxLength={80} /></label>
      <label className="field">Что должен помнить Claude<textarea name="description" defaultValue={project.description} rows={5} maxLength={2000} placeholder="Чем занимается клиент, стиль, пожелания, что нельзя" /></label>
      <label className="field">Адрес рабочего сайта<input name="liveUrl" type="url" defaultValue={project.liveUrl ?? ""} placeholder="https://" /></label>
      <div className="actions">
        <button className="btn">Сохранить</button>
        {confirm
          ? <button type="button" className="btn danger" onClick={() => void call("PATCH", `/api/projects/${project.id}`, { status: "archived" }).then((r) => r && router.push("/projects"))}>Да, убрать в архив</button>
          : <button type="button" className="btn ghost" onClick={() => setConfirm(true)}><Archive />В архив</button>}
      </div>
      <p className="muted">Ссылку для просмотра может открыть любой, у кого она есть. <button type="button" className="link" onClick={() => void call("POST", `/api/projects/${project.id}`, { action: "new-link" }).then((r) => r && toast("Старая ссылка больше не работает", "ok"))}>Выпустить новую</button></p>
    </form>
  );
}
