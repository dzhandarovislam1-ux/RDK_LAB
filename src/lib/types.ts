export type ModelKey = "fast" | "main" | "max";
export type RunStatus = "running" | "done" | "failed" | "cancelled" | "interrupted";
export type TaskStatus = "todo" | "doing" | "done";

export interface User { id: string; name: string; email: string; role: "admin" | "member"; color: string }
export interface Member extends User { lastSeen: number | null; spent: number }

export interface Project {
  id: string; name: string; client: string; description: string; status: string;
  repo: string | null; baseBranch: string | null; previewToken: string; liveUrl: string | null;
  createdAt: number; updatedAt: number; hasPreview: boolean; spent: number; runs: number;
}
export interface Message {
  id: string; projectId: string | null; userId: string | null; author: string; color: string;
  role: "user" | "assistant"; content: string; runId: string | null; designIds: string[];
  model: string | null; cost: number; demo: boolean; createdAt: number;
}
export interface PlanItem { title: string; status: "todo" | "doing" | "done" }
export interface Run {
  id: string; projectId: string; projectName: string; previewToken: string; userId: string; author: string;
  prompt: string; model: ModelKey; status: RunStatus; demo: boolean; summary: string | null; error: string | null;
  plan: PlanItem[]; cost: number; startedAt: number; finishedAt: number | null; commit: string | null; prUrl: string | null;
}
export type StepKind = "start" | "note" | "read" | "write" | "edit" | "delete" | "check" | "commit" | "error";
export interface Step {
  id: string; runId: string; kind: StepKind; title: string; path: string | null; diff: string | null;
  added: number; removed: number; ok: boolean; createdAt: number;
}
export interface Task {
  id: string; title: string; projectId: string | null; projectName: string | null; assigneeId: string | null;
  assignee: string | null; assigneeColor: string | null; ai: boolean; status: TaskStatus; runId: string | null;
  createdAt: number; doneAt: number | null;
}
export interface Design {
  id: string; title: string; sourceUrl: string | null; tag: string; projectId: string | null; projectName: string | null;
  author: string; width: number; height: number; createdAt: number;
}
export interface Activity {
  id: string; actor: "user" | "ai"; name: string; color: string; kind: string; text: string;
  projectId: string | null; runId: string | null; createdAt: number;
}
export interface Budget { limit: number; perRun: number; perUser: number; spent: number; reserved: number; byDay: { day: string; cost: number }[]; byModel: { label: string; cost: number }[] }
export interface Version { sha: string; title: string; at: number }

export type LiveEvent =
  | { t: "presence"; online: { id: string; path: string }[] }
  | { t: "message"; message: Message }
  | { t: "chat"; channel: string; text: string; done?: boolean }
  | { t: "run"; run: Run }
  | { t: "step"; step: Step }
  | { t: "code"; runId: string; path: string; text: string; reset: boolean }
  | { t: "note"; runId: string; text: string; reset: boolean }
  | { t: "activity"; item: Activity }
  | { t: "refresh" };
