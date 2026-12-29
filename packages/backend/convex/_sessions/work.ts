import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { allocateNumId } from "../numId";
import { buildSessionBranchName } from "../_git/branchNames";
import { ensureMainChat, type ChatSettingsSource } from "../_sessionChats/helpers";
import {
  getAIModelProvider,
  normalizeAIModel,
  PROJECT_TASK_DEFAULT_MODEL,
} from "../validators";
import { resolveDefaultProviderAccountId } from "../_userProviderAccounts/defaults";
import { insertSessionRepos } from "./insertRepos";
import { syncBoardMembership } from "../_agentTasks/boardTags";
import { projectActivityFor } from "../_agentTasks/closeTimes";
import { resolveSessionBaseBranch } from "./baseBranch";
import type { TaskStatus } from "@eva/shared/taskMeta";
import type { WorkSession } from "./record";


/** What a new piece of work starts with; everything else stays unset. */
export type NewWork = {
  repo: Doc<"githubRepos">;
  createdBy: Id<"users">;
  title: string;
  workStatus: TaskStatus;
  description?: string;
  projectId?: Id<"projects">;
  baseBranch?: string;
  tags?: string[];
  priority?: Doc<"sessions">["priority"];
  attachmentStorageIds?: Id<"_storage">[];
  phaseLabel?: string;
  approvedAt?: number;
  origin?: Doc<"sessions">["origin"];
  personal?: true;
  linkedRepos?: readonly Doc<"githubRepos">[];
  installDependencies?: boolean;
  chat?: ChatSettingsSource;
};

/** The model and traits a new work chat starts on: the project task default, else the repo's defaults. */
export async function workChatSeed(
  db: DatabaseReader,
  work: { repoId: Id<"githubRepos">; projectId?: Id<"projects">; userId: Id<"users"> },
): Promise<ChatSettingsSource> {
  const repo = await db.get(work.repoId);
  const model =
    work.projectId !== undefined
      ? PROJECT_TASK_DEFAULT_MODEL
      : normalizeAIModel(repo?.defaultModel);
  const providerAccountId = await resolveDefaultProviderAccountId(db, work.userId, model);
  return {
    lastModel: model,
    provider: getAIModelProvider(model),
    providerAccountId,
    lastReasoningLevel: repo?.defaultReasoningLevel,
    lastThinkingEnabled: repo?.defaultThinkingEnabled,
    lastUse1mContext: repo?.defaultUse1mContext,
    lastFastMode: repo?.defaultFastMode,
  };
}

/**
 * Inserts a new piece of work (B14): a session row that holds its record,
 * status closed and no sandbox until it runs, with its main chat and run
 * summary. Standalone sessions, project sessions and Drafts all start here.
 */
export async function insertWorkSession(
  ctx: MutationCtx,
  work: NewWork,
): Promise<WorkSession> {
  const now = Date.now();
  const { computerId } = work.repo;
  if (computerId !== undefined && work.workStatus !== "draft") {
    throw new Error("Only a chat that runs now can use your computer");
  }
  const sessionId = await ctx.db.insert("sessions", {
    lastReplyFailedRun: false,
    ...(computerId === undefined ? {} : { computerId, controlsComputer: true }),
    repoId: work.repo._id,
    userId: work.createdBy,
    createdBy: work.createdBy,
    title: work.title,
    status: "closed",
    numId: await allocateNumId(ctx.db, work.repo._id, "sessions"),
    baseBranch: resolveSessionBaseBranch({ baseBranch: work.baseBranch }, work.repo),
    createdAt: now,
    updatedAt: now,
    workStatus: work.workStatus,
    projectId: work.projectId,
    description: work.description,
    tags: work.tags,
    priority: work.priority,
    attachmentStorageIds: work.attachmentStorageIds?.length ? work.attachmentStorageIds : undefined,
    phaseLabel: work.phaseLabel,
    approvedAt: work.approvedAt,
    origin: work.origin,
    personal: work.personal,
  });
  const branchName = buildSessionBranchName(sessionId);
  await ctx.db.patch(sessionId, { branchName });
  await insertSessionRepos(
    ctx,
    { sessionId, branchName },
    (work.linkedRepos ?? []).filter((repo) => repo._id !== work.repo._id),
    work.installDependencies ?? true,
  );
  await ctx.db.insert("agentTaskRunSummaries", { sessionId, repoId: work.repo._id });
  const session = await ctx.db.get(sessionId);
  if (!session) throw new Error("Session was not created");
  await syncBoardMembership(ctx.db, undefined, session);
  if (work.workStatus === "in_progress" && work.projectId) {
    session.projectActivityId = await projectActivityFor(ctx.db, session);
    await ctx.db.patch(sessionId, { projectActivityId: session.projectActivityId });
  }
  await ensureMainChat(
    ctx,
    session,
    work.chat ??
      (await workChatSeed(ctx.db, {
        repoId: work.repo._id,
        projectId: work.projectId,
        userId: work.createdBy,
      })),
  );
  return { ...session, workStatus: work.workStatus };
}
