"use client";
import { ArrowUp, Hammer, Image as ImageIcon, MessageCircle, Square, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/lib/client";
import { MODELS } from "@/lib/models";
import type { Design, ModelKey, Project, Run } from "@/lib/types";
import { Modal } from "./ui";

interface Props {
  designs: Design[];
  /** Проект уже выбран: поле стоит внутри него. null — общий чат. undefined — выбрать в самом поле. */
  projectId?: string | null;
  projects?: Project[];
  defaultMode?: "create" | "chat";
  busy?: boolean;
  onRun?: (r: Run) => void;
  onStop?: () => void;
}

export function Composer({ designs, projectId, projects = [], defaultMode = "create", busy, onRun, onStop }: Props) {
  const router = useRouter();
  const pick = projectId === undefined;
  const [mode, setMode] = useState(projectId === null ? "chat" : defaultMode);
  const [text, setText] = useState("");
  const [model, setModel] = useState<ModelKey>("main");
  const [target, setTarget] = useState(projects[0]?.id ?? "new");
  const [name, setName] = useState("");
  const [refs, setRefs] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [sending, setSending] = useState(false);
  const fresh = pick && target === "new";

  async function send() {
    const body = text.trim();
    if (!body || sending || busy) return;
    setSending(true);
    let project = pick ? target : projectId;
    if (fresh) {
      const made = await call<{ project: Project }>("POST", "/api/projects", { name: name.trim() || body.split(/\s+/).slice(0, 5).join(" ").slice(0, 60) });
      if (!made) return setSending(false);
      project = made.project.id;
      setTarget(project);
    }
    if (mode === "create") {
      const r = await call<{ run: Run }>("POST", "/api/runs", { projectId: project, prompt: body, model, designIds: refs });
      if (r) { clear(); if (onRun) onRun(r.run); else router.push(`/studio?run=${r.run.id}`); }
    } else {
      const r = await call("POST", "/api/chat", { projectId: project, text: body, model, designIds: refs });
      if (r) { clear(); if (pick) router.push(`/projects/${project}`); }
    }
    setSending(false);
  }
  const clear = () => { setText(""); setRefs([]); setName(""); };
  const chosen = refs.map((id) => designs.find((d) => d.id === id)).filter((d) => d !== undefined);

  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {pick && (
        <div className="composer-where">
          <label className="select"><span className="sr">Проект</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="new">Новый проект</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {fresh && <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Название проекта" aria-label="Название проекта" maxLength={80} />}
        </div>
      )}
      <textarea
        value={text} onChange={(e) => setText(e.target.value)} rows={pick ? 3 : 2} maxLength={12000}
        aria-label={mode === "create" ? "Задача для Claude" : "Сообщение"}
        placeholder={mode === "create" ? "Опишите, что сделать: сайт, раздел или правку" : "Спросите Claude или обсудите идею"}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
      />
      {chosen.length > 0 && (
        <div className="refs">
          {chosen.map((d) => (
            <button key={d.id} type="button" onClick={() => setRefs(refs.filter((x) => x !== d.id))} aria-label={`Убрать референс ${d.title}`}>
              <img src={`/api/designs/${d.id}`} alt="" /><X />
            </button>
          ))}
        </div>
      )}
      <div className="composer-bar">
        {projectId !== null && (
          <div className="switch" role="group" aria-label="Режим">
            <button type="button" aria-pressed={mode === "create"} onClick={() => setMode("create")}><Hammer />Создать</button>
            <button type="button" aria-pressed={mode === "chat"} onClick={() => setMode("chat")}><MessageCircle />Обсудить</button>
          </div>
        )}
        <label className="select"><span className="sr">Модель</span>
          <select value={model} onChange={(e) => setModel(e.target.value as ModelKey)} title={MODELS[model].hint}>
            {(Object.keys(MODELS) as ModelKey[]).map((k) => <option key={k} value={k}>{MODELS[k].label}</option>)}
          </select>
        </label>
        <button type="button" className="icon-btn" onClick={() => setChoosing(true)} aria-label="Приложить референс" title="Приложить референс"><ImageIcon /></button>
        {busy && onStop
          ? <button type="button" className="send stop" onClick={onStop} aria-label="Остановить"><Square /></button>
          : <button className="send" disabled={!text.trim() || sending || busy} aria-label="Отправить"><ArrowUp /></button>}
      </div>
      <Modal open={choosing} onClose={() => setChoosing(false)} title="Референсы для Claude">
        {designs.length === 0
          ? <p className="empty">Пока нет ни одного референса. Добавьте картинки на странице «Дизайны», и их можно будет приложить к задаче.</p>
          : <>
              <p className="muted">До четырёх картинок. Claude возьмёт из них настроение, цвета и приёмы.</p>
              <div className="ref-grid">
                {designs.map((d) => {
                  const on = refs.includes(d.id);
                  return <button key={d.id} type="button" aria-pressed={on} disabled={!on && refs.length >= 4} onClick={() => setRefs(on ? refs.filter((x) => x !== d.id) : [...refs, d.id])}><img src={`/api/designs/${d.id}`} alt={d.title} loading="lazy" /></button>;
                })}
              </div>
              <button type="button" className="btn" onClick={() => setChoosing(false)}>Готово</button>
            </>}
      </Modal>
    </form>
  );
}
