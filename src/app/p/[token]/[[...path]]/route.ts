import { readFile, stat } from "node:fs/promises";
import { one } from "@/lib/db";
import { safeRel } from "@/lib/safe-path";
import { resolveIn, siteRoot } from "@/lib/workspace";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json", webmanifest: "application/manifest+json", txt: "text/plain; charset=utf-8", xml: "application/xml", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg",
  jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif", gif: "image/gif", ico: "image/x-icon", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", pdf: "application/pdf",
};
/**
 * Код сайта написал ИИ, поэтому он изолирован: sandbox без allow-same-origin даёт странице пустой источник.
 * Она не видит cookies панели и не может обращаться к её API от имени человека.
 */
const SAFE = {
  "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups allow-modals", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow",
};
const page = (status: number, title: string, text: string) => new Response(
  `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;gap:8px;text-align:center;padding:24px;background:#070b1a;color:#dfe7ff;font:17px/1.5 system-ui"><h1 style="margin:0;font-size:24px">${title}</h1><p style="margin:0;color:#9fadd6">${text}</p>`,
  { status, headers: { ...SAFE, "Content-Type": "text/html; charset=utf-8" } });

export async function GET(req: Request, ctx: { params: Promise<{ token: string; path?: string[] }> }) {
  const { token, path = [] } = await ctx.params;
  const p = /^[0-9a-f]{32}$/.test(token) ? one<{ id: string }>("SELECT id FROM projects WHERE preview_token=? AND status!='archived'", token) : undefined;
  if (!p) return page(404, "Ссылка не работает", "Возможно, команда выпустила новую.");
  const base = siteRoot(p.id);
  if (base === null) return page(404, "Здесь пока пусто", "Сайт появится, как только Claude создаст первую страницу.");
  // Без имени файла относительные ссылки сайта указывали бы мимо.
  if (!path.length) return new Response(null, { status: 307, headers: { ...SAFE, Location: `/p/${token}/index.html` } });
  try {
    let rel = path.map(decodeURIComponent).join("/");
    if (!/\.[a-z0-9]+$/i.test(rel)) rel += (await stat(resolveIn(p.id, (base ? base + "/" : "") + rel)).catch(() => null))?.isDirectory() ? "/index.html" : ".html";
    const type = TYPES[rel.split(".").at(-1)!.toLowerCase()];
    if (!type || rel.split("/").some((s) => s.startsWith("."))) return page(404, "Такой страницы нет", "Проверьте адрес.");
    const body = await readFile(resolveIn(p.id, safeRel((base ? base + "/" : "") + rel)));
    return new Response(new Uint8Array(body), { headers: { ...SAFE, "Content-Type": type } });
  } catch { return page(404, "Такой страницы нет", "Проверьте адрес."); }
}
