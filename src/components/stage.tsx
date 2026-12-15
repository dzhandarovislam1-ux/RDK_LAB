"use client";
import hljs from "highlight.js/lib/core";
import css from "highlight.js/lib/languages/css";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import { Check, CircleAlert, Eye, FileCode2, FilePlus2, GitCommitHorizontal, MessageSquareText, Monitor, Pencil, Play, RotateCw, SearchCheck, Smartphone, Square, SquareArrowOutUpRight, Tablet, Trash2 } from "lucide-react";
import Link from "next/link";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { call, span, usd } from "@/lib/client";
import { MODELS } from "@/lib/models";
import type { Run, Step, StepKind } from "@/lib/types";
import { useLive, useLiveState } from "./live";
import { Status } from "./ui";

for (const [n, l] of Object.entries({ css, javascript, json, markdown, typescript, xml })) hljs.registerLanguage(n, l);
const LANG: Record<string, string> = { html: "xml", htm: "xml", svg: "xml", xml: "xml", vue: "xml", css: "css", scss: "css", js: "javascript", mjs: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript", json: "json", md: "markdown" };

/** Код с подсветкой. hljs сам экранирует текст, поэтому чужой HTML здесь не выполнится. */
export const Code = memo(function Code({ text, path, typing }: { text: string; path: string; typing?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const lines = text.split("\n");
  // Во время набора показываем только конец длинного файла: подсветка всего текста на каждый кусок тормозила бы.
  const from = typing ? Math.max(0, lines.length - 300) : 0;
  const shown = from ? lines.slice(from).join("\n") : text;
  const lang = LANG[path.split(".").at(-1)?.toLowerCase() ?? ""];
  const html = useMemo(() => (lang && shown.length < 200_000 ? hljs.highlight(shown, { language: lang }).value : null), [shown, lang]);
  useLayoutEffect(() => { if (typing && box.current) box.current.scrollTop = box.current.scrollHeight; }, [text, typing]);
  return (
    <div className={"code" + (typing ? " typing" : "")} ref={box} tabIndex={0} role="region" aria-label={`Код ${path}`}>
      <pre className="gutter" aria-hidden="true">{lines.slice(from).map((_, i) => from + i + 1).join("\n")}</pre>
      <pre>{html === null ? <code>{shown}</code> : <code dangerouslySetInnerHTML={{ __html: html }} />}</pre>
    </div>
  );
});

function Diff({ step }: { step: Step }) {
  if (step.kind === "write" && step.removed === 0) return <Code text={(step.diff ?? "").replace(/^\+/gm, "")} path={step.path ?? ""} />;
  return (
    <div className="code" tabIndex={0} role="region" aria-label={`Изменения ${step.path ?? ""}`}>
      <pre className="diff">{(step.diff ?? "").split("\n").map((l, i) => <span key={i} className={step.kind === "check" ? "" : l[0] === "+" ? "add" : l[0] === "-" ? "del" : ""}>{l || " "}{"\n"}</span>)}</pre>
    </div>
  );
}

const WIDTHS = { desktop: 1280, tablet: 820, phone: 390 } as const;
type Device = keyof typeof WIDTHS;

/** Готовый сайт в изолированном окне. */
export function Preview({ token, version, empty }: { token: string; version: number | string; empty?: boolean }) {
  const [device, setDevice] = useState<Device>("desktop");
  const [manual, setManual] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect();
    if (!el) return;
    ro.current = new ResizeObserver(([e]) => setBox({ w: e!.contentRect.width, h: e!.contentRect.height }));
    ro.current.observe(el);
  }, []);
  const width = WIDTHS[device], scale = box.w ? Math.min(1, box.w / width) : 0;
  return (
    <div className="preview">
      <div className="preview-bar">
        <div className="switch small" role="group" aria-label="Размер экрана">
          {([["desktop", Monitor, "Компьютер"], ["tablet", Tablet, "Планшет"], ["phone", Smartphone, "Телефон"]] as const).map(([k, Icon, label]) => (
            <button key={k} type="button" aria-pressed={device === k} onClick={() => setDevice(k)} aria-label={label} title={label}><Icon /></button>
          ))}
        </div>
        <span className="grow" />
        <button type="button" className="icon-btn" onClick={() => setManual((n) => n + 1)} aria-label="Обновить" title="Обновить"><RotateCw /></button>
        <a className="icon-btn" href={`/p/${token}/`} target="_blank" rel="noreferrer" aria-label="Открыть в новой вкладке" title="Открыть в новой вкладке"><SquareArrowOutUpRight /></a>
      </div>
      <div className="preview-box" ref={ref}>
        {empty
          ? <p className="empty">Здесь появится сайт, как только Claude создаст первую страницу.</p>
          : scale > 0 && <iframe key={`${version}-${manual}`} src={`/p/${token}/`} title="Предпросмотр сайта" sandbox="allow-scripts allow-forms allow-popups allow-modals" style={{ width, height: box.h / scale, transform: `scale(${scale})`, marginLeft: Math.max(0, (box.w - width * scale) / 2) }} />}
      </div>
    </div>
  );
}

const ICON: Record<StepKind, typeof Check> = { start: Play, note: MessageSquareText, read: Eye, write: FilePlus2, edit: Pencil, delete: Trash2, check: SearchCheck, commit: GitCommitHorizontal, error: CircleAlert };

interface Data { run: Run; steps: Step[]; live: { path: string; code: string; note: string } | null }

/** Показ работы: план, каждое действие, код по мере написания и сайт, который из него получается. */
export function Stage({ runId, withPreview }: { runId: string; withPreview?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<"code" | "site">("code");
  const [now, setNow] = useState(0);
  const { epoch } = useLiveState();
  const early = useRef<Step[]>([]);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let stale = false;
    early.current = [];
    void call<Data>("GET", `/api/runs/${runId}`).then((d) => {
      if (!d || stale) return;
      // Шаги, пришедшие, пока грузился снимок, не должны потеряться.
      const have = new Set(d.steps.map((s) => s.id));
      setData({ ...d, steps: [...d.steps, ...early.current.filter((s) => !have.has(s.id))] });
    });
    return () => { stale = true; };
  }, [runId, epoch]);
  useEffect(() => { setData(null); setSelected(null); }, [runId]);

  useLive((e) => {
    if (e.t === "run" && e.run.id === runId) setData((d) => d && { ...d, run: e.run, live: e.run.status === "running" ? d.live : null });
    if (e.t === "step" && e.step.runId === runId) {
      early.current.push(e.step);
      setData((d) => {
        if (!d || d.steps.some((s) => s.id === e.step.id)) return d;
        const live = e.step.kind === "note" ? { path: "", code: "", ...d.live, note: "" } : { path: "", code: "", note: d.live?.note ?? "" };
        return { ...d, steps: [...d.steps, e.step], live };
      });
    }
    if (e.t === "code" && e.runId === runId) setData((d) => d && { ...d, live: { note: d.live?.note ?? "", path: e.path, code: (e.reset ? "" : d.live?.code ?? "") + e.text } });
    if (e.t === "note" && e.runId === runId) setData((d) => d && { ...d, live: { path: "", code: "", ...d.live, note: (e.reset ? "" : d.live?.note ?? "") + e.text } });
  });

  const running = data?.run.status === "running";
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  const count = data?.steps.length ?? 0;
  useEffect(() => { if (running && list.current) list.current.scrollTop = list.current.scrollHeight; }, [count, running, data?.live?.note]);

  if (!data) return <div className="stage loading" aria-busy="true"><p className="thinking">Открываю работу</p></div>;
  const { run, steps, live } = data;
  const fileSteps = steps.filter((s) => s.diff);
  const typing = running && !!live?.code && !selected;
  const step = selected ? steps.find((s) => s.id === selected) : fileSteps.filter((s) => s.kind !== "check").at(-1);
  const done = run.plan.filter((p) => p.status === "done").length;
  const writes = steps.filter((s) => s.kind === "write" || s.kind === "edit" || s.kind === "delete").length;
  const hasSite = steps.some((s) => s.path?.endsWith("index.html")) || !running;

  return (
    <div className={"stage" + (withPreview ? " wide" : "")}>
      <header className="stage-head">
        <div>
          <h2>{run.prompt}</h2>
          <p><Status s={run.status} />{run.demo && <span className="demo-tag">демо</span>}<span>{run.author}</span>{withPreview && <Link href={`/projects/${run.projectId}`}>{run.projectName}</Link>}</p>
        </div>
        <dl>
          <div><dt>Время</dt><dd>{span((run.finishedAt ?? Math.max(now, run.startedAt)) - run.startedAt)}</dd></div>
          <div><dt>Расход</dt><dd>{usd(run.cost)}</dd></div>
          <div><dt>Модель</dt><dd>{run.demo ? "нет" : MODELS[run.model].label}</dd></div>
        </dl>
        {running && <button type="button" className="btn ghost" onClick={() => void call("DELETE", `/api/runs/${run.id}`)}><Square />Остановить</button>}
      </header>

      <section className="stage-steps" aria-label="Ход работы">
        {run.plan.length > 0 && (
          <div className="plan">
            <p><strong>План</strong><span>{done} из {run.plan.length}</span></p>
            <div className="meter"><i style={{ width: `${(done / run.plan.length) * 100}%` }} /></div>
            <ul>{run.plan.map((p, i) => <li key={i} className={p.status === "doing" && !running ? "todo" : p.status}>{p.status === "done" ? <Check /> : <i />}{p.title}</li>)}</ul>
          </div>
        )}
        <ol ref={list} className="steps">
          {steps.map((s) => {
            const Icon = ICON[s.kind];
            const inner = (
              <>
                <span className="step-icon"><Icon /></span>
                <span className="step-text"><span>{s.title}</span>{s.path && <code>{s.path}</code>}</span>
                {(s.added > 0 || s.removed > 0) && <span className="lines">{s.added > 0 && <b>+{s.added}</b>}{s.removed > 0 && <em>−{s.removed}</em>}</span>}
              </>
            );
            return (
              <li key={s.id} className={`step ${s.kind}${s.ok ? "" : " bad"}`}>
                {s.diff ? <button type="button" aria-pressed={selected === s.id} onClick={() => { setSelected(selected === s.id ? null : s.id); setView("code"); }}>{inner}</button> : <div>{inner}</div>}
              </li>
            );
          })}
          {running && live?.code && <li className="step now"><div><span className="step-icon"><FileCode2 /></span><span className="step-text"><span>Пишет</span><code>{live.path}</code></span></div></li>}
          {running && live?.note && <li className="step now note"><div><span className="step-icon"><MessageSquareText /></span><span className="step-text"><span>{live.note}</span></span></div></li>}
          {running && !live?.code && !live?.note && <li className="step now"><div><span className="step-icon"><i className="dot" /></span><span className="step-text"><span className="thinking">Думает</span></span></div></li>}
        </ol>
      </section>

      {withPreview && (
        <div className="switch stage-switch" role="group" aria-label="Что показать">
          <button type="button" aria-pressed={view === "code"} onClick={() => setView("code")}><FileCode2 />Код</button>
          <button type="button" aria-pressed={view === "site"} onClick={() => setView("site")}><Monitor />Сайт</button>
        </div>
      )}
      <section className={"stage-code" + (view === "code" ? "" : " off")} aria-label="Код">
        <p className="file-name"><FileCode2 />{typing ? live!.path : step?.path ?? (step ? step.title : "Код появится здесь")}
          {selected && running && <button type="button" className="link" onClick={() => setSelected(null)}>К живому коду</button>}
        </p>
        {typing ? <Code text={live!.code} path={live!.path} typing /> : step ? <Diff step={step} /> : <p className="empty">{running ? "Claude ещё не начал писать файлы." : "В этой работе файлы не менялись."}</p>}
      </section>
      {withPreview && <section className={"stage-site" + (view === "site" ? "" : " off")} aria-label="Сайт"><Preview token={run.previewToken} version={`${run.id}-${writes}-${run.status}`} empty={!hasSite} /></section>}
    </div>
  );
}
