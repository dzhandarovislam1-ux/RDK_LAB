import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { LiveProvider } from "@/components/live";
import { Nav } from "@/components/nav";
import { Toasts } from "@/components/ui";
import { hasKey } from "@/lib/ai/loop";
import { currentUser } from "@/lib/auth";
import { members, runs } from "@/lib/queries";

export default async function Panel({ children }: { children: ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <LiveProvider>
      <div className="shell">
        <Nav user={user} members={members()} working={runs(10).filter((r) => r.status === "running").map((r) => r.id)} />
        <main className="main">
          {!hasKey() && <p className="demo-bar">Демо-режим: ключ Claude не подключён.<span> Вместо ИИ работает заготовленный пример, деньги не тратятся.</span></p>}
          {children}
        </main>
      </div>
      <Toasts />
    </LiveProvider>
  );
}
