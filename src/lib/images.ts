import { Oops } from "./api.ts";

/** Тип и размер по содержимому файла. Расширению и заголовкам не верим. */
export function imageInfo(b: Buffer): { mime: string; width: number; height: number } | null {
  if (b.length < 30) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return { mime: "image/png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.toString("latin1", 0, 4) === "GIF8") return { mime: "image/gif", width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8X") return { mime: "image/webp", width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    if (kind === "VP8L") { const n = b.readUInt32LE(21); return { mime: "image/webp", width: (n & 0x3fff) + 1, height: ((n >> 14) & 0x3fff) + 1 }; }
    return { mime: "image/webp", width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length && b[i] === 0xff; ) {
      const m = b[i + 1]!;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { mime: "image/jpeg", width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

const isPin = (u: URL) => u.protocol === "https:" && !u.port && (/^([a-z]{2,3}\.|www\.)?pinterest\.(com|[a-z]{2}|co\.uk|com\.au)$/.test(u.hostname) || u.hostname === "pin.it");

/** Картинка по ссылке на пин. Сервер ходит только на сайты Pinterest, чтобы через него нельзя было заглянуть во внутреннюю сеть. */
export async function pinImage(link: string): Promise<{ data: Buffer; title: string }> {
  const sorry = new Oops("Не получилось забрать картинку с Pinterest. Скопируйте саму картинку и вставьте её сюда через Ctrl+V.");
  let url: URL;
  try { url = new URL(link); } catch { throw new Oops("Это не похоже на ссылку"); }
  if (!isPin(url)) throw new Oops("По ссылке забираются только пины Pinterest. Для других сайтов скопируйте картинку и вставьте через Ctrl+V.");
  const opts = { signal: AbortSignal.timeout(12_000), redirect: "manual" as const };
  try {
    for (let i = 0; i < 4 && url.hostname === "pin.it"; i++) {
      const to = (await fetch(url, opts)).headers.get("location");
      if (!to) throw sorry;
      url = new URL(to, url);
      // pin.it сначала ведёт на api.pinterest.com, и только оттуда на сам пин.
      if (url.hostname === "api.pinterest.com") { const next = (await fetch(url, opts)).headers.get("location"); if (!next) throw sorry; url = new URL(next, url); }
      if (!isPin(url)) throw sorry;
    }
    const id = url.pathname.match(/\/pin\/(?:[^/]*--)?(\d+)/)?.[1];
    if (!id) throw new Oops("Нужна ссылка на один пин, например pinterest.com/pin/123456");
    const meta = await fetch(`https://www.pinterest.com/oembed.json?url=${encodeURIComponent(`https://www.pinterest.com/pin/${id}/`)}`, opts);
    if (!meta.ok) throw sorry;
    const info = (await meta.json()) as { thumbnail_url?: string; title?: string };
    const img = new URL(info.thumbnail_url ?? "");
    if (img.protocol !== "https:" || img.hostname !== "i.pinimg.com") throw sorry;
    // oEmbed отдаёт миниатюру; та же картинка лежит рядом в ширине 736.
    const big = new URL(img.href.replace(/\/\d+x(\d+(_RS)?)?\//, "/736x/"));
    let res = await fetch(big, opts);
    if (!res.ok) res = await fetch(img, opts);
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > 5_000_000) throw sorry;
    return { data: Buffer.from(await res.arrayBuffer()), title: (info.title ?? "").trim().slice(0, 120) || "Пин" };
  } catch (e) {
    if (e instanceof Oops) throw e;
    console.error("pinterest:", e);
    throw sorry;
  }
}
