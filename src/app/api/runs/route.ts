import { startRun } from "@/lib/ai/build";
import { api, body, ids, Oops, optId, str } from "@/lib/api";
import { one } from "@/lib/db";
import { isModelKey } from "@/lib/models";

export const POST = api(async ({ req, user }) => {
  const b = await body(req);
  if (!isModelKey(b.model)) throw new Oops("Выберите модель");
  const taskId = optId(b.taskId);
  if (taskId && one("SELECT 1 FROM tasks WHERE id=? AND status='doing' AND ai=1", taskId)) throw new Oops("Claude уже делает эту задачу", 409);
  return { run: startRun({ user, projectId: optId(b.projectId) ?? "", prompt: str(b.prompt, "Задача", 12_000), model: b.model, designIds: ids(b.designIds), taskId }) };
});
