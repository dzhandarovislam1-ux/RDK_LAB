import { cancelRun, liveOf } from "@/lib/ai/build";
import { api, Oops } from "@/lib/api";
import { runById, steps } from "@/lib/queries";

export const GET = api<{ id: string }>(({ params }) => {
  const run = runById(params.id);
  if (!run) throw new Oops("Работа не найдена", 404);
  return { run, steps: steps(run.id), live: liveOf(run.id) };
});
/** Остановить работу. */
export const DELETE = api<{ id: string }>(({ params }) => {
  if (!cancelRun(params.id)) throw new Oops("Эта работа уже закончилась", 409);
});
