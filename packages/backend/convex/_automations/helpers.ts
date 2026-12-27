import type { GenericDatabaseReader } from "convex/server";
import type { DatabaseWriter } from "../_generated/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { resolveCanonicalRepoId } from "../_githubRepos/helpers";
import { hasRepoAccess } from "../functions";
import { filterActiveEntities } from "../numId";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { resolveAutomationDoc } from "./systemAutomations";

export { buildAutomationRunBranchName } from "../_git/branchNames";

export async function getAutomationWithAccess(
  db: GenericDatabaseReader<DataModel>,
  automationId: Id<"automations">,
  userId: Id<"users">,
): Promise<Doc<"automations">> {
  const automation = await db.get(automationId);
  if (!automation) throw new Error("Automation not found");
  if (!(await hasRepoAccess(db, automation.repoId, userId))) {
    throw new Error("Not authorized");
  }
  return automation;
}

/** Keep run history, badges and the workflow journal independent of tool output. */
export async function storeRunActivity(
  db: DatabaseWriter,
  run: Doc<"automationRuns">,
  log: string,
) {
  if (run.activityLogId) {
    await db.patch(run.activityLogId, { log });
    return;
  }
  const activityLogId = await db.insert("messageActivityLogs", { log });
  await db.patch(run._id, { activityLogId, activityLog: undefined });
}

export async function loadRunWithAccess(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  runId: Id<"automationRuns">,
): Promise<{ run: Doc<"automationRuns">; automation: Doc<"automations"> }> {
  const run = await db.get(runId);
  if (!run) throw new Error("Run not found");
  const automation = await getAutomationWithAccess(
    db,
    run.automationId,
    userId,
  );
  return { run, automation };
}

export async function listAutomationsForRepo(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Array<Doc<"automations">>> {
  return automationsVisibleInRepo(
    repoId,
    await resolveCanonicalRepoId(db, repoId),
    (id) =>
      readAllPages((cursor) =>
        pagedReader(db)
          .query("automations")
          .withIndex("by_repo", (q) => q.eq("repoId", id))
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      ),
  );
}

export async function automationsVisibleInRepo(
  repoId: Id<"githubRepos">,
  canonicalId: Id<"githubRepos">,
  loadRepoRows: (
    repoId: Id<"githubRepos">,
  ) => Promise<Array<Doc<"automations">>>,
): Promise<Array<Doc<"automations">>> {
  if (canonicalId === repoId) {
    return filterActiveEntities(await loadRepoRows(repoId)).map(resolveAutomationDoc);
  }

  const [localAutomations, canonicalAutomations] = await Promise.all([
    loadRepoRows(repoId),
    loadRepoRows(canonicalId),
  ]);
  const appAutomations = filterActiveEntities(localAutomations).filter(
    (automation) => automation.shared !== true,
  );

  const sharedAutomations = filterActiveEntities(canonicalAutomations).filter(
    (automation) => automation.shared === true,
  );

  return [...sharedAutomations, ...appAutomations].map(resolveAutomationDoc);
}

export async function resolveAutomationRepoId(
  db: GenericDatabaseReader<DataModel>,
  contextRepoId: Id<"githubRepos">,
  shared: boolean,
): Promise<Id<"githubRepos">> {
  if (shared) {
    return resolveCanonicalRepoId(db, contextRepoId);
  }
  return contextRepoId;
}
