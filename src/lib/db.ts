import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

export const DATA = process.env.DATA_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "data");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL,
  role TEXT NOT NULL, password TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, last_seen INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY, created_by TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER);
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, name TEXT NOT NULL, client TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active', repo TEXT, base_branch TEXT, preview_token TEXT UNIQUE NOT NULL, live_url TEXT,
  created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, project_id TEXT, user_id TEXT, role TEXT NOT NULL, content TEXT NOT NULL,
  run_id TEXT, design_ids TEXT NOT NULL DEFAULT '[]', model TEXT, cost INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_project ON messages(project_id, created_at);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, project_id TEXT NOT NULL, user_id TEXT NOT NULL, prompt TEXT NOT NULL, model TEXT NOT NULL,
  status TEXT NOT NULL, demo INTEGER NOT NULL, summary TEXT, error TEXT, plan TEXT NOT NULL DEFAULT '[]', cost INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL, finished_at INTEGER, commit_sha TEXT, pr_url TEXT);
CREATE INDEX IF NOT EXISTS runs_started ON runs(started_at);
CREATE TABLE IF NOT EXISTS steps(id TEXT PRIMARY KEY, run_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, path TEXT, diff TEXT,
  added INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0, ok INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS steps_run ON steps(run_id, created_at);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, title TEXT NOT NULL, project_id TEXT, assignee_id TEXT, ai INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'todo', run_id TEXT, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, done_at INTEGER);
CREATE TABLE IF NOT EXISTS designs(id TEXT PRIMARY KEY, title TEXT NOT NULL, source_url TEXT, mime TEXT NOT NULL, tag TEXT NOT NULL DEFAULT '',
  project_id TEXT, user_id TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS usage(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, project_id TEXT, run_id TEXT, model TEXT NOT NULL,
  input INTEGER NOT NULL, output INTEGER NOT NULL, cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL, cost INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS usage_at ON usage(created_at);
CREATE TABLE IF NOT EXISTS activity(id TEXT PRIMARY KEY, actor TEXT NOT NULL, user_id TEXT, kind TEXT NOT NULL, text TEXT NOT NULL,
  project_id TEXT, run_id TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS activity_at ON activity(created_at);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const g = globalThis as unknown as { __rdkDb?: DatabaseSync };

function open() {
  mkdirSync(path.join(DATA, "workspaces"), { recursive: true });
  mkdirSync(path.join(DATA, "designs"), { recursive: true });
  const db = new DatabaseSync(path.join(DATA, "rdk.db"));
  db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
  db.exec(SCHEMA);
  // Сервер перезапустился: работа, которая шла в этот момент, уже не продолжится.
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    db.prepare("UPDATE tasks SET status='todo' WHERE status='doing' AND run_id IN (SELECT id FROM runs WHERE status='running')").run();
    db.prepare("UPDATE runs SET status='interrupted', error='Сервер перезапустился во время работы', finished_at=? WHERE status='running'").run(Date.now());
  }
  return db;
}
export const db = () => (g.__rdkDb ??= open());

type Row = Record<string, any>;
// SQLite отдаёт строки без прототипа, а React не принимает такие объекты в клиентские компоненты. Поэтому копируем.
export const all = <T = Row>(sql: string, ...args: SQLInputValue[]) => db().prepare(sql).all(...args).map((r) => ({ ...r })) as T[];
export const one = <T = Row>(sql: string, ...args: SQLInputValue[]) => {
  const r = db().prepare(sql).get(...args);
  return (r && { ...r }) as T | undefined;
};
export const run = (sql: string, ...args: SQLInputValue[]) => Number(db().prepare(sql).run(...args).changes);

export function insert(table: string, row: Record<string, SQLInputValue>) {
  const keys = Object.keys(row);
  run(`INSERT INTO ${table}(${keys.join(",")}) VALUES(${keys.map(() => "?").join(",")})`, ...keys.map((k) => row[k]!));
}
export const newId = () => randomBytes(8).toString("hex");

export const setting = (key: string, fallback: string) => one<{ value: string }>("SELECT value FROM settings WHERE key=?", key)?.value ?? fallback;
export const setSetting = (key: string, value: string) =>
  run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, value);
