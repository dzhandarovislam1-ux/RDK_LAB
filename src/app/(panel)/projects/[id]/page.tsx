import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectView } from "@/components/project-view";
import { answering } from "@/lib/ai/chat";
import { connected } from "@/lib/github";
import { guard } from "@/lib/guard";
import { designs, messages, projectById, runs } from "@/lib/queries";
export const metadata: Metadata = { title: "Проект" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await guard();
  const { id } = await params, p = projectById(id);
  if (!p || p.status === "archived") notFound();
  return <ProjectView key={id} project={p} initial={messages(id)} answering={answering(id)} designs={designs()} runs={runs(20, id)} github={connected()} />;
}
