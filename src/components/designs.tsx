"use client";
import { ExternalLink, ImagePlus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { call, toast } from "@/lib/client";
import type { Design, Project } from "@/lib/types";
import { Modal, Time } from "./ui";

const PLACES: [string, (q: string) => string][] = [
  ["Pinterest", (q) => `https://www.pinterest.com/search/pins/?q=${q}`],
  ["Behance", (q) => `https://www.behance.net/search/projects?search=${q}`],
  ["Dribbble", (q) => `https://dribbble.com/search/${q}`],
  ["Awwwards", (q) => `https://www.awwwards.com/websites/?text=${q}`],
];
const IDEAS = ["dark dashboard ui", "coffee shop website", "minimal portfolio", "barbershop landing", "real estate website", "restaurant menu web design", "beauty salon website", "bold typography web"];

/** Уменьшаем перед отправкой: для Claude больше 1568 px не нужно, а каждая лишняя точка стоит денег. */
async function shrink(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.86));
  return blob ? new File([blob], file.name.replace(/\.\w+$/, ".webp"), { type: blob.type }) : file;
}

export function Designs({ designs, projects }: { designs: Design[]; projects: Project[] }) {
  const [q, setQ] = useState("");
  const [project, setProject] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [open, setOpen] = useState<Design | null>(null);

  const add = useCallback(async (files: File[], link = "") => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length && !link) return toast("Подходят картинки PNG, JPG, WebP и GIF");
    setBusy(true);
    let ok = 0;
    for (const f of images.length ? images.slice(0, 12) : [null]) {
      const form = new FormData();
      if (f) { form.set("file", await shrink(f)); form.set("title", /^image\.\w+$/.test(f.name) ? "Из буфера" : f.name.replace(/\.\w+$/, "")); }
      if (link) form.set("link", link);
      if (project) form.set("projectId", project);
      if (await call("POST", "/api/designs", form)) ok++;
    }
    setBusy(false);
    if (ok) toast(ok > 1 ? `Добавлено: ${ok}` : "Референс добавлен", "ok");
    return ok > 0;
  }, [project]);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) { e.preventDefault(); void add(files); }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [add]);

  const search = (i: number, text = q) => { const v = text.trim(); if (v) window.open(PLACES[i]![1](encodeURIComponent(v)), "_blank", "noopener"); };
  const byLink = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = e.currentTarget;
    if (await add([], String(new FormData(f).get("link")).trim())) f.reset();
  };
  const list = project ? designs.filter((d) => d.projectId === project) : designs;

  return (
    <div className={"designs" + (drag ? " drag" : "")}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false); }}
      onDrop={(e) => { setDrag(false); if (e.dataTransfer.files.length) { e.preventDefault(); void add([...e.dataTransfer.files]); } }}>
      <header className="page-head"><div><h1>Дизайны</h1><p className="muted">Нашли красивое, сохранили сюда, приложили к задаче</p></div></header>

      <section className="card find">
        <h2>Найти идею</h2>
        <form className="find-form" onSubmit={(e) => { e.preventDefault(); search(0); }}>
          <label className="search-big"><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Например, сайт кофейни" aria-label="Что искать" /></label>
          <button className="btn" disabled={!q.trim()}>Искать в Pinterest</button>
          {PLACES.slice(1).map(([name], i) => <button key={name} type="button" className="btn ghost" disabled={!q.trim()} onClick={() => search(i + 1)}>{name}</button>)}
        </form>
        <div className="chips" aria-label="Готовые запросы">{IDEAS.map((t) => <button key={t} type="button" onClick={() => { setQ(t); search(0, t); }}>{t}</button>)}</div>
      </section>

      <section className="card save">
        <h2>Сохранить в подборку</h2>
        <label className={"drop" + (busy ? " busy" : "")}>
          <ImagePlus /><span><strong>{busy ? "Сохраняю" : "Вставьте картинку через Ctrl+V"}</strong>или перетащите файл, или нажмите, чтобы выбрать</span>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple disabled={busy} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void add(f); }} />
        </label>
        <form className="link-form" onSubmit={(e) => void byLink(e)}>
          <input name="link" type="url" required placeholder="Или ссылка на пин: pinterest.com/pin/…" aria-label="Ссылка на пин" />
          <button className="btn ghost" disabled={busy}>Забрать</button>
        </form>
      </section>

      <div className="mood-head">
        <h2>Подборка</h2>
        {projects.length > 0 && <label className="select"><span className="sr">Проект</span><select value={project} onChange={(e) => setProject(e.target.value)}><option value="">Все проекты</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      </div>
      {list.length === 0 ? <div className="card empty-card"><p className="empty">{project ? "Для этого проекта референсов пока нет. Новые картинки сохранятся сразу в него." : "Подборка пустая. Откройте Pinterest, скопируйте понравившуюся картинку и нажмите здесь Ctrl+V."}</p></div> : (
        <div className="mood">{list.map((d) => (
          <button key={d.id} type="button" onClick={() => setOpen(d)} style={{ aspectRatio: `${d.width} / ${Math.min(d.height, d.width * 2.2)}` }}>
            <img src={`/api/designs/${d.id}`} alt={d.title} loading="lazy" /><span>{d.title}</span>
          </button>
        ))}</div>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ""}>
        {open && <div className="stack">
          <img className="full" src={`/api/designs/${open.id}`} alt={open.title} />
          <p className="muted">{[open.author, open.projectName].filter(Boolean).join(", ")}, <Time at={open.createdAt} /></p>
          <div className="actions">
            {open.sourceUrl && <a className="btn ghost" href={open.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink />Источник</a>}
            <button type="button" className="btn ghost" onClick={() => { if (confirm("Удалить этот референс?")) void call("DELETE", `/api/designs/${open.id}`).then((r) => r && setOpen(null)); }}><Trash2 />Удалить</button>
          </div>
        </div>}
      </Modal>
    </div>
  );
}
