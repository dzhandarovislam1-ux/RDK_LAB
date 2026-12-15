import type { Metadata } from "next";
import { Designs } from "@/components/designs";
import { guard } from "@/lib/guard";
import { designs, projects } from "@/lib/queries";
export const metadata: Metadata = { title: "Дизайны" };
export default async function Page() { await guard(); return <Designs designs={designs()} projects={projects()} />; }
