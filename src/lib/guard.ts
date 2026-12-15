import { redirect } from "next/navigation";
import { currentUser } from "./auth.ts";
/** Каждая страница проверяет вход сама: layout при переходах внутри панели не перезапускается. */
export async function guard() { return (await currentUser()) ?? redirect("/login"); }
