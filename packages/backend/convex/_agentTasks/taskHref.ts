import { entityHref, projectTaskPath, repoBasePath } from "@eva/shared";
import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";

/** The page of a piece of work: its project page for a project session, else its session page. */
export async function taskHref(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  session: Pick<Doc<"sessions">, "_id" | "numId" | "projectId">,
  knownProject?: Doc<"projects"> | null,
): Promise<string> {
  if (session.projectId === undefined) {
    return entityHref("session", repo, session.numId);
  }
  const project =
    knownProject === undefined ? await db.get(session.projectId) : knownProject;
  return project?.numId !== undefined && session.numId !== undefined
    ? projectTaskPath(repoBasePath(repo), project.numId, session.numId)
    : entityHref("session", repo, session.numId);
}
