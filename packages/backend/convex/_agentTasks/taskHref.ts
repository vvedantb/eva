import { entityHref, projectTaskPath, repoBasePath } from "@eva/shared";
import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { findWorkSession } from "../_sessions/owner";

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
