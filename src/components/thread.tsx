"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { call, usd } from "@/lib/client";
import { MODELS } from "@/lib/models";
import type { Design, Message, ModelKey, Run } from "@/lib/types";
import { Composer } from "./composer";
import { useLive, useLiveState } from "./live";
import { Avatar, Time } from "./ui";

const Text = ({ children }: { children: string }) => (
  <div className="md"><Markdown remarkPlugins={[remarkGfm]} components={{ a: (p) => <a href={p.href} target="_blank" rel="noreferrer">{p.children}</a>, img: () => null }}>{children}</Markdown></div>
);

interface Props { projectId: string | null; initial: Message[]; answering: string | null; designs: Design[]; activeRun?: Run | null; onRun?: (r: Run) => void; onOpenRun?: (id: string) => void }

/** Общая переписка: её одновременно видит вся команда. */
export function Thread({ projectId, initial, answering, designs, activeRun, onRun, onOpenRun }: Props) {
  const [list, setList] = useState(initial);
  const [live, setLive] = useState<string | null>(answering);
  const { epoch } = useLiveState();
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const channel = projectId ?? "team";

  useLive((e) => {
    if (e.t === "message" && e.message.projectId === projectId) {
      setList((l) => (l.some((m) => m.id === e.message.id) ? l : [...l, e.message]));
      if (e.message.role === "assistant" && !e.message.runId) setLive(null);
    }
    if (e.t === "chat" && e.channel === channel) setLive((t) => (e.done ? null : (t ?? "") + e.text));
  });
  // После обрыва связи берём переписку заново.
  useEffect(() => {
    if (!epoch) return;
    void call<{ messages: Message[]; answering: string | null }>("GET", "/api/chat" + (projectId ? `?project=${projectId}` : "")).then((d) => { if (d) { setList(d.messages); setLive(d.answering); } });
  }, [epoch, projectId]);
  useLayoutEffect(() => { const b = box.current; if (b && stick.current) b.scrollTop = b.scrollHeight; }, [list, live]);

  return (
    <div className="thread">
      <div className="thread-list" ref={box} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }}>
        {list.length === 0 && live === null && (
          <p className="empty">{projectId ? "Напишите первую задачу. Claude сделает сайт, а вы увидите каждый шаг." : "Общий чат команды с Claude. Всё, что здесь пишут, видят все."}</p>
        )}
        {list.map((m) => (
          <article key={m.id} className={"msg " + m.role}>
            <Avatar name={m.author} color={m.color} size={30} />
            <div>
              <header><strong>{m.author}</strong>{m.demo && <span className="demo-tag">демо</span>}<Time at={m.createdAt} /></header>
              {m.role === "assistant" ? <Text>{m.content}</Text> : <p className="plain">{m.content}</p>}
              {m.designIds.length > 0 && <div className="refs">{m.designIds.map((id) => <img key={id} src={`/api/designs/${id}`} alt="Референс" />)}</div>}
              {m.role === "assistant" && (m.runId || m.cost > 0) && (
                <footer>
                  {m.runId && (onOpenRun ? <button type="button" className="link" onClick={() => onOpenRun(m.runId!)}>Как это делалось</button> : <Link href={`/studio?run=${m.runId}`}>Как это делалось</Link>)}
                  {m.cost > 0 && <span>{MODELS[m.model as ModelKey]?.label}, {usd(m.cost)}</span>}
                </footer>
              )}
            </div>
          </article>
        ))}
        {live !== null && (
          <article className="msg assistant">
            <Avatar name="Claude" color="#4fe3f0" size={30} on />
            <div><header><strong>Claude</strong></header>{live ? <Text>{live}</Text> : <p className="thinking">Думает</p>}</div>
          </article>
        )}
        {activeRun && (
          <article className="msg assistant">
            <Avatar name="Claude" color="#4fe3f0" size={30} on />
            <div><header><strong>Claude</strong></header><p className="thinking">{activeRun.plan.find((p) => p.status === "doing")?.title ?? "Принимается за работу"}</p></div>
          </article>
        )}
      </div>
      <Composer
        designs={designs} projectId={projectId} defaultMode="create" busy={live !== null || !!activeRun} onRun={onRun}
        onStop={() => void (activeRun ? call("DELETE", `/api/runs/${activeRun.id}`) : call("POST", "/api/chat", { projectId, stop: true }))}
      />
    </div>
  );
}
