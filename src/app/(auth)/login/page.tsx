import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { currentUser, hasUsers } from "@/lib/auth";

export const metadata: Metadata = { title: "Вход" };
export default async function Login() {
  if (await currentUser()) redirect("/");
  if (!hasUsers()) redirect("/setup");
  return <AuthForm kind="login" />;
}
