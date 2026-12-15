import { checkSite } from "../check.ts";
import { diffText } from "../diff.ts";
import { PathError, safeRel } from "../safe-path.ts";
import type { PlanItem, StepKind } from "../types.ts";
import * as ws from "../workspace.ts";
import type { Tool, ToolOut } from "./loop.ts";

const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: "object" as const, properties, required });
const file = { type: "string", description: "Путь от корня проекта, например index.html или css/site.css" };

export const READ_TOOLS: Tool[] = [
  { name: "list_files", description: "Список файлов проекта с размерами.", eager_input_streaming: true, input_schema: obj({}, []) },
  { name: "read_file", description: "Прочитать текстовый файл проекта целиком.", eager_input_streaming: true, input_schema: obj({ path: file }, ["path"]) },
];

const planItem = obj({ title: { type: "string", description: "2–6 слов" }, status: { type: "string", enum: ["todo", "doing", "done"] } }, ["title", "status"]);

export const BUILD_TOOLS: Tool[] = [
  {
    name: "update_plan", eager_input_streaming: true,
    description: "Показать команде план работы и отметить, что готово. Передавай план целиком.",
    input_schema: obj({ steps: { type: "array", items: planItem } }, ["steps"]),
  },
  ...READ_TOOLS,
  {
    name: "write_file", eager_input_streaming: true,
    description: "Создать файл или полностью заменить его. Сначала path, затем contents.",
    input_schema: obj({ path: file, contents: { type: "string", description: "Полное содержимое файла" } }, ["path", "contents"]),
  },
  {
    name: "edit_file", eager_input_streaming: true,
    description: "Заменить один фрагмент в существующем файле. old_text должен встречаться в файле ровно один раз и совпадать до символа.",
    input_schema: obj({ path: file, old_text: { type: "string" }, new_text: { type: "string" } }, ["path", "old_text", "new_text"]),
  },
  { name: "delete_file", description: "Удалить ненужный файл.", eager_input_streaming: true, input_schema: obj({ path: file }, ["path"]) },
  {
    name: "check_site", eager_input_streaming: true,
    description: "Проверить сайт: битые ссылки на свои файлы, ошибки в скриптах, viewport, alt. Вызывай перед завершением.",
    input_schema: obj({}, []),
  },
];

export interface StepIn { kind: StepKind; title: string; path?: string; diff?: string; added?: number; removed?: number; ok?: boolean }
export interface Sink { step: (s: StepIn) => void; plan: (p: PlanItem[]) => void }

/** Выполняет один инструмент. Одинаково работает для Claude и для демо. */
export async function runTool(projectId: string, name: string, input: Record<string, unknown>, sink: Sink): Promise<ToolOut> {
  const text = (k: string): string => {
    const v = input[k];
    if (typeof v !== "string") throw new PathError(`INVALID_INPUT: нужен параметр ${k} со строкой`);
    return v;
  };
  try {
    switch (name) {
      case "update_plan": {
        const raw: unknown[] = Array.isArray(input.steps) ? input.steps : [];
        const plan = raw
          .filter((s): s is PlanItem => {
            const i = s as Partial<PlanItem> | null;
            return !!i && typeof i.title === "string" && ["todo", "doing", "done"].includes(String(i.status));
          })
          .slice(0, 10)
          .map((s) => ({ title: s.title.slice(0, 90), status: s.status }));
        if (!plan.length) return { text: "INVALID_INPUT: steps пуст", error: true };
        sink.plan(plan);
        return { text: "План показан команде." };
      }
      case "list_files": {
        const files = await ws.listFiles(projectId);
        return { text: files.length ? files.map((f) => `${f.path} (${f.size} байт)`).join("\n") : "Проект пустой." };
      }
      case "read_file": {
        const p = safeRel(text("path"));
        const body = await ws.readText(projectId, p);
        sink.step({ kind: "read", title: "Прочитал файл", path: p });
        return { text: body || "(файл пустой)" };
      }
      case "write_file": {
        const p = safeRel(text("path"));
        const next = text("contents");
        const before = await ws.readText(projectId, p).catch(() => null);
        await ws.writeText(projectId, p, next);
        const d = diffText(before ?? "", next);
        sink.step({ kind: "write", title: before === null ? "Создал файл" : "Переписал файл", path: p, diff: d.text, added: d.added, removed: d.removed });
        return { text: `Сохранено: ${p}` };
      }
      case "edit_file": {
        const p = safeRel(text("path"));
        const old = text("old_text");
        const body = await ws.readText(projectId, p);
        const first = old ? body.indexOf(old) : -1;
        if (first < 0) return { text: `Фрагмент не найден в ${p}. Прочитай файл и повтори с точным текстом.`, error: true };
        if (body.indexOf(old, first + 1) >= 0) return { text: `Фрагмент встречается в ${p} несколько раз. Добавь соседние строки, чтобы он стал уникальным.`, error: true };
        const result = body.slice(0, first) + text("new_text") + body.slice(first + old.length);
        await ws.writeText(projectId, p, result);
        const d = diffText(body, result);
        sink.step({ kind: "edit", title: "Изменил файл", path: p, diff: d.text, added: d.added, removed: d.removed });
        return { text: `Изменено: ${p}` };
      }
      case "delete_file": {
        const p = safeRel(text("path"));
        await ws.remove(projectId, p);
        sink.step({ kind: "delete", title: "Удалил файл", path: p });
        return { text: `Удалено: ${p}` };
      }
      case "check_site": {
        const problems = await checkSite(projectId);
        sink.step({ kind: "check", title: problems.length ? `Проверка нашла замечания: ${problems.length}` : "Проверка пройдена", diff: problems.join("\n") || undefined, ok: !problems.length });
        return { text: problems.length ? problems.join("\n") : "Замечаний нет." };
      }
      default:
        return { text: `Инструмента ${name} нет.`, error: true };
    }
  } catch (e) {
    if (!(e instanceof PathError)) throw e;
    sink.step({ kind: "error", title: e.message, ok: false });
    return { text: e.message, error: true };
  }
}
