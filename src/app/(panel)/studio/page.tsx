import type { Metadata } from "next";
import { Studio } from "@/components/lists";
import { optId } from "@/lib/api";
import { guard } from "@/lib/guard";
import { runs } from "@/lib/queries";
export const metadata: Metadata = { title: "Студия" };
export default async function Page({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  await guard();
  return <Studio runs={runs(40)} selected={optId((await searchParams).run)} />;
}
