import type { Metadata } from "next";
import { Projects } from "@/components/lists";
import { connected } from "@/lib/github";
import { guard } from "@/lib/guard";
import { projects } from "@/lib/queries";
export const metadata: Metadata = { title: "Проекты" };
export default async function Page() { await guard(); return <Projects projects={projects()} github={connected()} />; }
