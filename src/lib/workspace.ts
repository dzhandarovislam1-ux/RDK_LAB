import { execFile } from "node:child_process";
import { promises as fs, existsSync, mkdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { DATA } from "./db.ts";
import { PathError, safeRel } from "./safe-path.ts";
import type { Version } from "./types.ts";

const exec = promisify(execFile);
const SKIP = new Set([".git", "node_modules", ".next", "dist", "build", ".cache", "vendor"]);
export const MAX_FILE = 400_000;

export function root(projectId: string) {
  if (!/^[0-9a-f]{16}$/.test(projectId)) throw new PathError("Неизвестный проект");
  return path.join(DATA, "workspaces", projectId);
}

/** Полный путь внутри проекта. Символические ссылки, ведущие наружу, не пропускает. */
export function resolveIn(projectId: string, rel: string) {
  const base = root(projectId);
  const full = path.join(base, safeRel(rel));
  let probe = full;
  while (!existsSync(/*turbopackIgnore: true*/ probe)) probe = path.dirname(probe);
  const real = realpathSync(/*turbopackIgnore: true*/ probe), realBase = realpathSync(/*turbopackIgnore: true*/ base);
  if (real !== realBase && !real.startsWith(realBase + path.sep)) throw new PathError("Путь ведёт за пределы проекта");
  return full;
}

/**
 * Git всегда получает явную папку проекта: иначе при отсутствии .git он поднялся бы выше и нашёл чужой репозиторий.
 * Хуки, ссылки и сохранённые пароли этого компьютера отключены.
 */
export async function git(projectId: string, args: string[], env: Record<string, string> = {}) {
  const dir = root(projectId);
  const { stdout } = await exec("git", [
    "-c", "core.hooksPath=/dev/null", "-c", "core.symlinks=false", "-c", "core.autocrlf=false", "-c", "core.fsmonitor=false",
    "-c", "core.longpaths=true", "-c", "core.quotepath=false", "-c", "commit.gpgsign=false", "-c", "credential.helper=", "-c", "protocol.ext.allow=never",
    "-c", "user.name=RDK LAB", "-c", "user.email=lab@localhost",
    `--git-dir=${path.join(dir, ".git")}`, `--work-tree=${dir}`, ...args,
  ], { cwd: dir, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...env }, maxBuffer: 20e6, timeout: 120_000, windowsHide: true });
  return stdout;
}

export async function create(projectId: string) {
  mkdirSync(root(projectId), { recursive: true });
  await git(projectId, ["init", "-q", "-b", "main"]);
  await git(projectId, ["commit", "-q", "--allow-empty", "-m", "Начало проекта"]);
}

export async function listFiles(projectId: string, max = 600) {
  const base = root(projectId), out: { path: string; size: number }[] = [];
  async function walk(dir: string, rel: string) {
    const items = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const it of items.sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= max) return;
      const r = rel ? `${rel}/${it.name}` : it.name;
      if (it.isDirectory()) { if (!SKIP.has(it.name)) await walk(path.join(dir, it.name), r); }
      else if (it.isFile()) {
        try { safeRel(r); } catch { continue; }
        out.push({ path: r, size: (await fs.stat(path.join(dir, it.name))).size });
      }
    }
  }
  await walk(base, "");
  return out;
}

export async function readText(projectId: string, rel: string) {
  const full = resolveIn(projectId, rel);
  const st = await fs.stat(full).catch(() => null);
  if (!st?.isFile()) throw new PathError(`Файла ${rel} нет`);
  if (st.size > MAX_FILE) throw new PathError(`Файл ${rel} слишком большой`);
  const buf = await fs.readFile(full);
  if (buf.subarray(0, 8000).includes(0)) throw new PathError(`${rel} не текстовый файл`);
  return buf.toString("utf8");
}
export async function writeText(projectId: string, rel: string, text: string) {
  if (Buffer.byteLength(text) > MAX_FILE) throw new PathError(`Файл ${rel} слишком большой`);
  const full = resolveIn(projectId, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, text);
}
export async function remove(projectId: string, rel: string) {
  await fs.unlink(resolveIn(projectId, rel)).catch(() => { throw new PathError(`Файла ${rel} нет`); });
}

/** Папка, из которой показывается сайт. Если готовой страницы нет, предпросмотра тоже нет. */
export function siteRoot(projectId: string): string | null {
  for (const dir of ["", "public", "dist", "build", "docs"]) if (existsSync(path.join(root(projectId), dir, "index.html"))) return dir;
  return null;
}

export async function commit(projectId: string, message: string) {
  await git(projectId, ["add", "-A"]);
  if (!(await git(projectId, ["status", "--porcelain"])).trim()) return null;
  await git(projectId, ["commit", "-q", "-m", message.slice(0, 200)]);
  return (await git(projectId, ["rev-parse", "HEAD"])).trim();
}
export async function versions(projectId: string): Promise<Version[]> {
  const out = await git(projectId, ["log", "-40", "--format=%H%x1f%ct%x1f%s"]).catch(() => "");
  return out.trim().split("\n").filter(Boolean).map((l) => { const [sha, at, title] = l.split("\x1f"); return { sha: sha!, at: Number(at) * 1000, title: title! }; });
}
/** Возвращает файлы к выбранной версии новой записью в истории, так что ничего не теряется. */
export async function restore(projectId: string, sha: string) {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new PathError("Неизвестная версия");
  await commit(projectId, "Сохранено перед возвратом к версии");
  const title = (await git(projectId, ["log", "-1", "--format=%s", sha])).trim();
  await git(projectId, ["read-tree", "-u", "--reset", sha]);
  return commit(projectId, `Возврат к версии: ${title}`);
}
