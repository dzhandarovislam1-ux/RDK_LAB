import vm from "node:vm";
import { listFiles, readText, siteRoot } from "./workspace.ts";

/** Проверка готового сайта без его запуска: битые ссылки на свои файлы, ошибки в скриптах, забытые обязательные вещи. */
export async function checkSite(projectId: string): Promise<string[]> {
  const base = siteRoot(projectId);
  if (base === null) return ["Нет файла index.html, показывать пока нечего."];
  const prefix = base ? base + "/" : "";
  const files = (await listFiles(projectId, 5000)).map((f) => f.path).filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length));
  const have = new Set(files), problems: string[] = [];

  const local = (from: string, ref: string) => {
    const clean = ref.split(/[?#]/)[0]!.trim();
    if (!clean || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(clean)) return;
    if (clean.startsWith("/")) { problems.push(`${from}: путь «${ref}» начинается с «/». Нужен относительный, иначе он не откроется в предпросмотре.`); return; }
    let target: string;
    try { target = new URL(decodeURI(clean), `http://x/${from}`).pathname.slice(1); target = decodeURI(target); } catch { problems.push(`${from}: непонятная ссылка «${ref}»`); return; }
    if (target === "" || target.endsWith("/")) target += "index.html";
    if (!have.has(target) && !have.has(target + "/index.html")) problems.push(`${from}: ссылка на «${ref}», но такого файла нет.`);
  };

  for (const f of files) {
    if (!/\.(html?|css|m?js)$/i.test(f) || problems.length > 40) continue;
    const text = await readText(projectId, prefix + f).catch(() => null);
    if (text === null) continue;
    if (/\.html?$/i.test(f)) {
      const html = text.replace(/<!--[\s\S]*?-->/g, "");
      const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, "$1");
      for (const m of markup.matchAll(/\s(?:src|href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) local(f, m[1] ?? m[2] ?? "");
      const own = new Set([...markup.matchAll(/\sid\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]));
      for (const m of markup.matchAll(/\shref\s*=\s*["']#([^"']+)["']/gi)) if (!own.has(m[1]!) && m[1] !== "top") problems.push(`${f}: ссылка #${m[1]} никуда не ведёт, такого id нет.`);
      if (!/<meta[^>]+viewport/i.test(html)) problems.push(`${f}: нет meta viewport, на телефоне страница будет мелкой.`);
      if (!/<title>[^<]+<\/title>/i.test(html)) problems.push(`${f}: нет заголовка страницы (title).`);
      for (const m of markup.matchAll(/<img\b(?![^>]*\salt\s*=)[^>]*>/gi)) problems.push(`${f}: картинка без описания alt: ${m[0].slice(0, 80)}`);
      for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) if (!/\b(src|type)\s*=/i.test(m[1]!)) syntax(f, m[2]!, problems);
    } else if (/\.css$/i.test(f)) {
      const css = text.replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) if (!m[1]!.startsWith("#")) local(f, m[1]!);
      if ((css.match(/{/g)?.length ?? 0) !== (css.match(/}/g)?.length ?? 0)) problems.push(`${f}: не сходятся фигурные скобки.`);
    } else if (!/^\s*(import|export)\b/m.test(text)) syntax(f, text, problems);
  }
  return [...new Set(problems)].slice(0, 30);
}

/** Только разбор кода. Сам скрипт здесь никогда не выполняется. */
function syntax(file: string, code: string, problems: string[]) {
  try { new vm.Script(code, { filename: file }); } catch (e) { problems.push(`${file}: ошибка в скрипте: ${(e as Error).message}`); }
}
