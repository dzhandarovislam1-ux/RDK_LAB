import type { Metadata } from "next";
import { Team } from "@/components/team";
import { hasKey } from "@/lib/ai/loop";
import { budget } from "@/lib/budget";
import { connected } from "@/lib/github";
import { guard } from "@/lib/guard";
import { members } from "@/lib/queries";
export const metadata: Metadata = { title: "Команда" };
export default async function Page() { return <Team user={await guard()} members={members()} budget={budget()} claude={hasKey()} github={connected()} />; }
