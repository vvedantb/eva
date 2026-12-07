import { entityHref } from "@eva/shared";
import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { findWorkSession } from "../_sessions/owner";

/**
 * The page a task opens: its session's `/sessions/N` for a quick task or a
 * session's task record, so links skip the `/quick-tasks/N` redirect. A
 * project's task, or a task with no session yet, keeps `/quick-tasks/N`.
 */
export async function taskHref(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  task: Pick<Doc<"agentTasks">, "_id" | "numId" | "projectId">,
): Promise<string> {
  if (task.projectId === undefined) {
    const session = await findWorkSession(db, task);
    if (session?.numId !== undefined) {
      return entityHref("session", repo, session.numId);
    }
  }
  return entityHref("task", repo, task.numId);
}
