import type { Metadata } from "next";
import { Robot } from "@/components/orb";
import { Thread } from "@/components/thread";
import { answering } from "@/lib/ai/chat";
import { guard } from "@/lib/guard";
import { designs, messages } from "@/lib/queries";
export const metadata: Metadata = { title: "Claude" };
export default async function Page() {
  await guard();
  return (
    <div className="chat-page">
      <header className="page-head"><div><h1>Claude</h1><p className="muted">Один помощник на всю команду</p></div><Robot /></header>
      <section className="card"><Thread projectId={null} initial={messages(null)} answering={answering(null)} designs={designs()} /></section>
    </div>
  );
}
