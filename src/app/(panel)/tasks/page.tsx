import type { Metadata } from "next";
import { Tasks } from "@/components/lists";
import { guard } from "@/lib/guard";
import { members, projects, tasks } from "@/lib/queries";
export const metadata: Metadata = { title: "Задачи" };
export default async function Page() { await guard(); return <Tasks tasks={tasks()} projects={projects()} members={members()} />; }
