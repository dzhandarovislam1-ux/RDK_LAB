import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { hasUsers } from "@/lib/auth";

export const metadata: Metadata = { title: "Первый вход" };
export default async function Setup() {
  await connection();
  if (hasUsers()) redirect("/login");
  return <AuthForm kind="setup" needCode={!!process.env.SETUP_CODE || process.env.NODE_ENV === "production"} />;
}
