import { answering, ask, stopChat } from "@/lib/ai/chat";
import { api, body, ids, Oops, optId, str } from "@/lib/api";
import { isModelKey } from "@/lib/models";
import { messages } from "@/lib/queries";

export const GET = api(({ req }) => {
  const id = optId(new URL(req.url).searchParams.get("project"));
  return { messages: messages(id), answering: answering(id) };
});
export const POST = api(async ({ req, user }) => {
  const b = await body(req);
  const projectId = optId(b.projectId);
  if (b.stop) return stopChat(projectId);
  if (!isModelKey(b.model)) throw new Oops("Выберите модель");
  return { message: ask({ user, projectId, text: str(b.text, "Сообщение", 12_000), model: b.model, designIds: ids(b.designIds) }) };
});
