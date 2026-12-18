import { entityHref, projectTaskPath, repoBasePath } from "@eva/shared";
import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { findWorkSession } from "../_sessions/owner";

/**
 * The page a task opens: a quick task (a session's record) opens its
 * session's `/sessions/N`; a project's task opens in its project. A task
 * with neither yet keeps `/quick-tasks/N`, which redirects once it has one.
 */
export async function taskHref(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  task: Pick<Doc<"agentTasks">, "_id" | "numId" | "projectId">,
  knownProject?: Doc<"projects"> | null,
): Promise<string> {
  if (task.projectId === undefined) {
    const session = await findWorkSession(db, task);
    if (session?.numId !== undefined) {
      return entityHref("session", repo, session.numId);
    }
    return entityHref("task", repo, task.numId);
  }
  const project = knownProject === undefined ? await db.get(task.projectId) : knownProject;
  return project?.numId !== undefined && task.numId !== undefined
    ? projectTaskPath(repoBasePath(repo), project.numId, task.numId)
    : entityHref("task", repo, task.numId);
}
