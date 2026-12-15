import { Home } from "@/components/home";
import { budget } from "@/lib/budget";
import { guard } from "@/lib/guard";
import { activity, designs, projects, runs, tasks, weekStats } from "@/lib/queries";

export default async function Page() {
  const user = await guard();
  return <Home user={user} projects={projects()} runs={runs(6)} tasks={tasks()} designs={designs()} activity={activity(12)} budget={budget()} week={weekStats()} />;
}
