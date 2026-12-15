import { writeFile } from "node:fs/promises";
import path from "node:path";
import { log } from "@/lib/activity";
import { api, Oops, optId, str } from "@/lib/api";
import { publish } from "@/lib/bus";
import { DATA, insert, newId } from "@/lib/db";
import { imageInfo, pinImage } from "@/lib/images";

const MAX = 5_000_000;

export const POST = api(async ({ req, user }) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX + 100_000) throw new Oops("Картинка больше 5 МБ");
  const form = await req.formData().catch(() => { throw new Oops("Не удалось прочитать картинку"); });
  const file = form.get("file"), link = str(form.get("link"), "Ссылка", 500, 0);
  let data: Buffer, title = str(form.get("title"), "Название", 120, 0);
  if (file instanceof File && file.size) {
    if (file.size > MAX) throw new Oops("Картинка больше 5 МБ");
    data = Buffer.from(await file.arrayBuffer());
  } else if (link) {
    const pin = await pinImage(link);
    data = pin.data; title ||= pin.title;
  } else throw new Oops("Добавьте картинку или ссылку на пин");
  const info = imageInfo(data);
  if (!info) throw new Oops("Подходят картинки PNG, JPG, WebP и GIF");
  if (link && !/^https:\/\//i.test(link)) throw new Oops("Ссылка должна начинаться с https://");
  const id = newId();
  await writeFile(path.join(DATA, "designs", id), data);
  insert("designs", { id, title: title || "Без названия", source_url: link || null, mime: info.mime, tag: str(form.get("tag"), "Метка", 30, 0),
    project_id: optId(form.get("projectId")), user_id: user.id, width: info.width, height: info.height, created_at: Date.now() });
  log({ actor: "user", userId: user.id, kind: "design", text: `добавляет референс «${title || "Без названия"}»` });
  publish({ t: "refresh" });
  return { id };
});
