import { Oops } from "./api.ts";
import { one, run } from "./db.ts";
import * as ws from "./workspace.ts";

const API = () => process.env.GITHUB_API_URL || "https://api.github.com";
const HOST = () => process.env.GITHUB_GIT_URL || "https://github.com";
export const connected = () => !!process.env.GITHUB_TOKEN;
export const isRepo = (s: string) => /^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(s) && !/(^|\/)\.+($|\/)/.test(s);

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  const res = await fetch(API() + url, {
    method, signal: AbortSignal.timeout(20_000), body: body ? JSON.stringify(body) : undefined,
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "rdk-lab", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  }).catch(() => { throw new Oops("GitHub не отвечает. Попробуйте ещё раз."); });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data as T;
  const why: Record<number, string> = { 401: "Токен GitHub не подходит или истёк.", 403: "Токену GitHub не хватает прав или исчерпан лимит запросов.", 404: "Репозиторий не найден, или у токена нет к нему доступа." };
  const detail = (data as { errors?: { message?: string }[]; message?: string });
  throw new Oops(why[res.status] ?? `GitHub отказал: ${detail.errors?.[0]?.message ?? detail.message ?? res.status}`);
}

/** Токен передаётся git через окружение, поэтому не попадает ни в историю команд, ни в настройки репозитория. */
function authEnv(): Record<string, string> {
  if (!process.env.GITHUB_TOKEN) return {};
  return { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `http.${HOST()}/.extraheader`,
    GIT_CONFIG_VALUE_0: "Authorization: Basic " + Buffer.from(`x-access-token:${process.env.GITHUB_TOKEN}`).toString("base64") };
}
const remote = (repo: string) => `${HOST()}/${repo}.git`;
const net = (id: string, args: string[]) => ws.git(id, args, authEnv()).catch((e: { stderr?: string }) => {
  console.error("git:", e.stderr);
  throw new Oops("Не удалось связаться с репозиторием. Проверьте токен и доступ к нему.");
});

export async function repoInfo(repo: string) {
  if (!isRepo(repo)) throw new Oops("Укажите репозиторий в виде владелец/название");
  return call<{ full_name: string; default_branch: string; private: boolean }>("GET", `/repos/${repo}`);
}
export async function importRepo(projectId: string, repo: string, branch: string) {
  await ws.create(projectId);
  await net(projectId, ["fetch", "-q", remote(repo), `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
  await ws.git(projectId, ["checkout", "-q", "-f", "-B", "main", `refs/remotes/origin/${branch}`]);
}
export async function createRepo(projectId: string, name: string) {
  if (!/^[\w.-]{1,90}$/.test(name)) throw new Oops("В названии репозитория только латиница, цифры, точка и дефис");
  const r = await call<{ full_name: string }>("POST", "/user/repos", { name, private: true });
  await ws.commit(projectId, "Текущее состояние проекта");
  run("UPDATE projects SET repo=?, base_branch='main' WHERE id=?", r.full_name, projectId);
  await net(projectId, ["push", "-q", remote(r.full_name), "HEAD:refs/heads/main"]);
  await ws.git(projectId, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  return r.full_name;
}
const repoOf = (projectId: string) => {
  const p = one<{ repo: string | null; base_branch: string | null }>("SELECT repo,base_branch FROM projects WHERE id=?", projectId);
  if (!p?.repo) throw new Oops("К проекту ещё не подключён репозиторий");
  return { repo: p.repo, base: p.base_branch ?? "main" };
};
/** Отправляет работу отдельной веткой. В основную ветку панель сама ничего не вносит. */
export async function openPull(projectId: string, title: string, text: string) {
  const { repo, base } = repoOf(projectId);
  await ws.commit(projectId, title);
  const sha = (await ws.git(projectId, ["rev-parse", "HEAD"])).trim();
  const ahead = await ws.git(projectId, ["rev-list", "--count", `refs/remotes/origin/${base}..HEAD`]).catch(() => "1");
  if (Number(ahead) === 0) throw new Oops("Новых изменений нет, отправлять нечего");
  const branch = `rdk-lab/${sha.slice(0, 10)}`;
  await net(projectId, ["push", "-q", remote(repo), `HEAD:refs/heads/${branch}`]);
  const pr = await call<{ html_url: string }>("POST", `/repos/${repo}/pulls`, { title: title.slice(0, 120), head: branch, base, body: text });
  return pr.html_url;
}
export async function pull(projectId: string) {
  const { repo, base } = repoOf(projectId);
  await ws.commit(projectId, "Сохранено перед обновлением из GitHub");
  await net(projectId, ["fetch", "-q", remote(repo), `+refs/heads/${base}:refs/remotes/origin/${base}`]);
  try { await ws.git(projectId, ["merge", "-q", "--no-edit", `refs/remotes/origin/${base}`]); }
  catch {
    await ws.git(projectId, ["merge", "--abort"]).catch(() => "");
    throw new Oops("Изменения в GitHub и в панели задели одни и те же строки. Панель ничего не поменяла: объедините их вручную.");
  }
}
export async function commits(repo: string) {
  const list = await call<{ sha: string; html_url: string; commit: { message: string; author: { name: string; date: string } } }[]>("GET", `/repos/${repo}/commits?per_page=8`);
  return list.map((c) => ({ sha: c.sha.slice(0, 7), url: c.html_url, title: c.commit.message.split("\n")[0]!, author: c.commit.author.name, at: Date.parse(c.commit.author.date) }));
}
