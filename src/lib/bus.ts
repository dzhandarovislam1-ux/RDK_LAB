import type { LiveEvent } from "./types.ts";

/** Общая шина: всё, что происходит в панели, сразу уходит на открытые вкладки всей команды. Один сервер, один процесс. */
interface Client { userId: string; path: string; send: (e: LiveEvent) => void; close: () => void }
const g = globalThis as unknown as { __rdkBus?: Set<Client> };
const clients = (g.__rdkBus ??= new Set());

export function publish(e: LiveEvent) {
  for (const c of clients) c.send(e);
}
export function online() {
  const map = new Map<string, string>();
  for (const c of clients) map.set(c.userId, c.path);
  return [...map].map(([id, path]) => ({ id, path }));
}
const announce = () => publish({ t: "presence", online: online() });

export function connect(client: Client) {
  clients.add(client);
  announce();
  return () => { if (clients.delete(client)) announce(); };
}
export function setPath(userId: string, path: string) {
  for (const c of clients) if (c.userId === userId) c.path = path;
  announce();
}
/** Отключает все вкладки человека, например когда ему закрыли доступ. */
export function kick(userId: string) {
  for (const c of [...clients]) if (c.userId === userId) c.close();
}
