"use client";
import { FolderKanban, House, ListTodo, LogOut, Palette, Radio, Sparkles, Users, WifiOff } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { call } from "@/lib/client";
import type { Member, User } from "@/lib/types";
import { useLive, useLiveState } from "./live";
import { Avatar } from "./ui";

const ITEMS = [
  { href: "/", label: "Главная", Icon: House }, { href: "/projects", label: "Проекты", Icon: FolderKanban }, { href: "/studio", label: "Студия", Icon: Radio },
  { href: "/chat", label: "Claude", Icon: Sparkles }, { href: "/designs", label: "Дизайны", Icon: Palette }, { href: "/tasks", label: "Задачи", Icon: ListTodo }, { href: "/team", label: "Команда", Icon: Users },
];
const where = (p: string) => ITEMS.findLast((i) => (i.href === "/" ? p === "/" : p.startsWith(i.href)))?.label ?? "В панели";
const here = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export function Nav({ user, members, working }: { user: User; members: Member[]; working: string[] }) {
  const path = usePathname();
  const { online, connected } = useLiveState();
  const [runs, setRuns] = useState(new Set(working));
  useLive((e) => { if (e.t === "run") setRuns((s) => { const n = new Set(s); if (e.run.status === "running") n.add(e.run.id); else n.delete(e.run.id); return n; }); });
  const item = (i: (typeof ITEMS)[number]) => (
    <Link key={i.href} href={i.href} aria-current={here(path, i.href) ? "page" : undefined}>
      <span className="nav-icon"><i.Icon />{i.href === "/studio" && runs.size > 0 && <i className="dot" />}</span><span>{i.label}</span>
    </Link>
  );
  const people = members.map((m) => ({ ...m, at: online.find((o) => o.id === m.id)?.path }));
  return (
    <>
      <aside className="rail">
        <Link href="/" className="logo" aria-label="RDK LAB, на главную"><img src="/icon.svg" alt="" width={40} height={40} /></Link>
        <nav aria-label="Разделы">{ITEMS.map(item)}</nav>
        <div className="rail-people" aria-label="Кто онлайн">
          {people.map((m) => <span key={m.id} title={`${m.name}: ${m.at ? where(m.at) : "не в сети"}`}><Avatar name={m.name} color={m.color} size={32} on={!!m.at} /></span>)}
        </div>
        <button type="button" className="icon-btn" aria-label={`Выйти, ${user.name}`} title="Выйти" onClick={() => void call("POST", "/api/auth/logout").then(() => location.assign("/login"))}><LogOut /></button>
      </aside>
      <header className="topbar">
        <Link href="/" className="brand">RDK LAB</Link>
        <Link href="/tasks" className="icon-btn" aria-label="Задачи"><ListTodo /></Link>
        <Link href="/team" aria-label="Команда"><Avatar name={user.name} color={user.color} size={36} on /></Link>
      </header>
      <nav className="bottombar" aria-label="Разделы">{ITEMS.slice(0, 5).map(item)}</nav>
      {!connected && <p className="offline" role="status"><WifiOff />Нет связи с сервером, переподключаюсь</p>}
    </>
  );
}
