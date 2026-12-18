import { modelBudgetLine } from "../_projects/modelBudget";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { entityVisible } from "../numId";
import { resolveSessionBaseBranch } from "./baseBranch";
import { loadTaskBaseBranch } from "../_agentTasks/resolveBaseBranch";
import { buildEditPrompt, chatSystemPrompt } from "./prompts";
import { resolveMessageTokens } from "../_mentions/resolveMessageTokens";
import { bareHarnessCommandPrompt } from "../_mentions/bareHarnessCommand";
import { resolveExperimentalFlags } from "../_auth/experimentalFlags";
import { buildCustomInstructionsBlock } from "../prompts";
import { listReadableSiblingRepos } from "../_githubRepos/sandboxRead";
import {
  detectModelHandoffFromMessages,
  hasDeliveredTurn,
  prependModelHandoffContext,
  readHandoffHistory,
} from "../_shared/modelHandoff";
import {
  buildSessionBranchName,
  resolveProjectBranchName,
} from "../_git/branchNames";
import { sandboxOwnerKey } from "@eva/shared";
import {
  loadSessionTask,
  sessionOwner,
  sessionSandboxProfile,
} from "./owner";
import { lastTurnPublishFailure } from "./resultTarget";
import { peopleSaidBlock } from "./quietMessages";
import { COORDINATOR_RULES, sessionSystemPrompt } from "./coordinatorRules";
import {
  childContextBlocks,
  coordinatorContextBlocks,
  heldContext,
  type HeldContext,
} from "./coordinatorContext";
import { getAIModelProvider } from "../_validators/aiModels";
import { formatInTimeZone } from "@eva/shared/timeZone";
import {
  formatProjectTaskTable,
  loadProjectTaskRows,
} from "../_projects/taskTable";

/**
 * Tools every session turn may use. Skill is required so the harness can invoke
 * Eva's system skills (eva-plan, eva-design, eva-ask, eva-capture, eva-audit, eva-grab-proof,
 * eva-resolve-conflicts), which is
 * how planning and design work now that turn modes are gone.
 */
export const SESSION_TOOLS = "Read,Write,Edit,Bash,Glob,Grep,Skill";

type TaskContextFields = Pick<
  Doc<"agentTasks">,
  "title" | "description" | "tags" | "taskNumber"
> & { status: string };

function withTaskContext(
  task: TaskContextFields,
  message: string,
): string {
  const numberLabel = task.taskNumber ? `#${task.taskNumber} ` : "";
  const descriptionBlock = task.description
    ? `\nTask description:\n${task.description}`
    : "";
  const tagsLine =
    task.tags && task.tags.length > 0 ? `\nTags: ${task.tags.join(", ")}` : "";
  return `In the sandbox for task ${numberLabel}"${task.title}" (status: ${task.status})${tagsLine}${descriptionBlock}

${message}`;
}

export function taskOwnerPrompt(
  task: TaskContextFields,
  message: string,
): { message: string } {
  const briefInMessage =
    task.description !== undefined &&
    task.description.trim() !== "" &&
    message.includes(task.description);
  return {
    message: withTaskContext(
      briefInMessage ? { ...task, description: undefined } : task,
      message,
    ),
  };
}

/**
 * Longest part of the project summary doc a turn's prompt carries. The agent
 * reads the rest with `get_eva_doc`.
 */
export const PROJECT_SUMMARY_PROMPT_MAX_CHARS = 6_000;

function joinBlocks(...blocks: string[]): string {
  return blocks.filter((block) => block.trim() !== "").join("\n\n");
}

async function projectBriefBlock(
  ctx: QueryCtx,
  project: Pick<Doc<"projects">, "description" | "summaryDocId">,
): Promise<string> {
  const summary = project.summaryDocId
    ? entityVisible(await ctx.db.get(project.summaryDocId))
    : null;
  const text = summary?.content.trim() ?? "";
  const max = PROJECT_SUMMARY_PROMPT_MAX_CHARS;
  const summaryBlock =
    summary && text
      ? `Project summary (Eva doc ${summary._id}; it can be out of date):\n${
          text.length > max
            ? `${text.slice(0, max)}\n[Cut at ${max} characters. Read the whole doc with get_eva_doc.]`
            : text
        }`
      : "";
  const context = project.description?.trim();
  return joinBlocks(
    context ? `Project context:\n${context}` : "",
    summaryBlock,
  );
}

/** Wording for `report_to_coordinator`, shared by the child task prompt and the MCP tool description. */
export const REPORT_KIND_RULE =
  'kind "report" is for information only: the task keeps working and no answer is needed.';
export const ASK_KIND_RULE =
  'When blocked or in need of a decision from the coordinator or a person (CI down, merge not possible, missing access, unclear scope), use kind "ask", then stop and end your turn: the answer starts your next run. An ask states the goal of the task, what you tried and the exact decision needed, so the coordinator can relay it with context.';

function childTaskRules(prBase: string): string {
  return `This task is one part of a project. The project's coordinator plans the work and other tasks run beside this one, each on its own branch and PR to ${prBase}.
- Do only this task. Keep your change safe to merge alone.
- Read sibling tasks, docs and the summary with list_agents (scope "project"), list_eva_docs and list_artifacts (scope "project") and read_chat_log. Never change a sibling's work.
- ${REPORT_KIND_RULE}
- ${ASK_KIND_RULE}
- When the brief or the coordinator tells you to merge after CI, finish those steps in the same turn before you end it: mark the PR ready, watch the checks, fix failures, then merge into ${prBase}. End the turn early only to send an ask. Without that instruction, do not merge: the coordinator asks the person first.
- If ${prBase} moved and your branch conflicts, rebase and fix the conflicts yourself.
- A message after your PR merged reopens this task: it starts from the latest ${prBase} on a new branch, and Eva opens a new PR.
- If this task spans several repos (a "Linked repositories" list), Eva opens one PR per repo after your run and puts the task description, with its merge order, in each PR body. Keep each repo's change safe to merge in that order. If the order changes, say so in your reply and report it to the coordinator.`;
}

/**
 * The project half of a child task's prompt: its place in the project, the
 * branch its PR targets (`prBase`: the project branch, or the base for an
 * older project) and the project brief (`projectBriefBlock`). The rules, the
 * brief and the repo System Prompt (`repoPrompt`) go in full or as a pointer
 * line when `held` shows the model already has them. A snapshot when the turn
 * starts (`ownerPromptContext`).
 */
export async function childTaskProjectBlock(
  ctx: QueryCtx,
  project: Pick<Doc<"projects">, "title" | "description" | "summaryDocId">,
  prBase: string,
  repoPrompt: string,
  held: HeldContext | undefined,
): Promise<{ text: string; repoPromptHeld: boolean; current: HeldContext }> {
  const context = childContextBlocks(
    {
      rules: childTaskRules(prBase),
      brief: await projectBriefBlock(ctx, project),
      repoPrompt,
    },
    held,
    project.summaryDocId,
  );
  return {
    text: joinBlocks(
      `This task is part of project "${project.title}".`,
      ...context.text,
    ),
    repoPromptHeld: context.repoPromptHeld,
    current: context.current,
  };
}

function coordinatorBranchRules(projectBranch: string, baseBranch: string): string {
  return `Branches: every child task opens its PR to the project branch ${projectBranch}, made from ${baseBranch}. CI runs on those PRs when the repo has it.
- Merging a child PR into ${projectBranch} follows the person's choice: when they asked for merge after CI, tell the task in its brief; otherwise ask the person before a task merges.
- Never merge ${projectBranch} into ${baseBranch} unless the person asks.`;
}

const NO_PROJECT_BRANCH_RULE = `Branches: this project has no project branch, so child-task PRs target the base branch and the preview never gets their changes. When the person asks for the preview, call use_project_branch first, then start_project_preview (or restart_project_preview when it already runs).`;

async function ownerPromptContext(
  ctx: QueryCtx,
  args: {
    session: Doc<"sessions">;
    chat: Doc<"sessionChats">;
    model: string;
    message: string;
    resendContext: boolean;
    repoSystemPrompt: string;
  },
): Promise<{
  message: string;
  prUrl?: string;
  inProject: boolean;
  repoPromptHeld?: boolean;
  coordinatorContext?: HeldContext;
}> {
  const { session, message } = args;
  const owner = sessionOwner(session);
  const loaded = await loadSessionTask(ctx.db, session);
  const task =
    owner.kind === "task" || loaded?.description !== undefined ? loaded : null;
  if (task) {
    const project = task.projectId ? await ctx.db.get(task.projectId) : null;
    const turn = taskOwnerPrompt(task, message);
    const held =
      project && !args.resendContext
        ? await heldContext(ctx, args.chat, args.model)
        : undefined;
    const projectBlock = project
      ? await childTaskProjectBlock(
          ctx,
          project,
          await loadTaskBaseBranch(ctx.db, task),
          args.repoSystemPrompt,
          held,
        )
      : undefined;
    return {
      message: projectBlock
        ? joinBlocks(projectBlock.text, turn.message)
        : turn.message,
      repoPromptHeld: projectBlock?.repoPromptHeld,
      coordinatorContext:
        projectBlock && getAIModelProvider(args.model) === "claude"
          ? projectBlock.current
          : undefined,
      prUrl: owner.kind === "standalone" ? session.prUrl : task.prUrl,
      inProject: project !== null,
    };
  }
  const projectId = owner.kind === "project" ? owner.projectId : undefined;
  const project = projectId ? await ctx.db.get(projectId) : null;
  if (project) {
    const timeZone = project.timeZone ?? "UTC";
    const held = args.resendContext
      ? undefined
      : await heldContext(ctx, args.chat, args.model);
    const context = coordinatorContextBlocks(
      {
        summary: await projectBriefBlock(ctx, project),
        table: formatProjectTaskTable(
          await loadProjectTaskRows(ctx.db, project, session.userId),
          timeZone,
        ),
      },
      held,
    );
    const rulesInTurn = sessionSystemPrompt(args.model, "project") === undefined;
    return {
      message: joinBlocks(
        `In the sandbox for project "${project.title}".`,
        rulesInTurn ? COORDINATOR_RULES : "",
        modelBudgetLine(project),
        project.usesProjectBranch === true
          ? coordinatorBranchRules(
              resolveProjectBranchName(project._id, project),
              resolveSessionBaseBranch(session, null),
            )
          : NO_PROJECT_BRANCH_RULE,
        `Person's time zone: ${timeZone}. Local time now: ${formatInTimeZone(Date.now(), timeZone)}.`,
        ...context.text,
        message,
      ),
      prUrl: project.prUrl,
      inProject: true,
      coordinatorContext:
        getAIModelProvider(args.model) === "claude" ? context.current : undefined,
    };
  }
  return { message, prUrl: session.prUrl, inProject: false };
}

/**
 * Builds the agent prompt for a chat turn (doc `@` mentions resolved, custom
 * instructions + system prompt folded in, led by the people-only messages
 * since the last turn: `peopleSaidBlock`). Shared single source of truth so
 * both the workflow's `getSessionData` query and the daemon-pull staging in the queue
 * dequeue produce byte-identical prompts — the daemon must run exactly what
 * the workflow would have handed it, never a second variant. Takes
 * already-fetched session/chat/repo/user docs so it works from either a query
 * or a mutation context (MutationCtx satisfies QueryCtx for the read-only
 * mention resolution).
 */
export async function buildSessionPrompt(
  ctx: QueryCtx,
  args: {
    session: Doc<"sessions">;
    chat: Doc<"sessionChats">;
    repo: Doc<"githubRepos">;
    user: Doc<"users"> | null;
    message: string;
    model: string;
    resendContext?: boolean;
  },
): Promise<{
  prompt: string;
  branchName: string;
  coordinatorContext?: HeldContext;
}> {
  const { session, chat, repo, user } = args;
  const { resolvedMessage, prefixBlock } = await resolveMessageTokens(
    ctx,
    args.message,
    { repoId: session.repoId, userId: session.userId },
  );
  const rootDirectory = repo.rootDirectory ?? "";
  const customInstructionsBlock = buildCustomInstructionsBlock(
    user?.role ?? undefined,
    user?.customInstructions ?? undefined,
  );

  const branchName = session.branchName || buildSessionBranchName(session._id);

  const bareCommand = bareHarnessCommandPrompt(resolvedMessage, args.model);
  if (bareCommand !== null) return { prompt: bareCommand, branchName };

  const [readableRepos, linkedRepoRows, owner, history, peopleSaid] =
    await Promise.all([
    listReadableSiblingRepos(ctx.db, session.userId, repo._id),
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessionRepos")
        .withIndex("by_session", (q) => q.eq("sessionId", session._id))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    ownerPromptContext(ctx, {
      session,
      chat,
      model: args.model,
      message: resolvedMessage,
      resendContext: args.resendContext === true,
      repoSystemPrompt: repo.systemPrompt ?? "",
    }),
    readHandoffHistory(ctx, chat._id),
    peopleSaidBlock(ctx, chat._id, {
      withMessageIds: sessionOwner(session).kind === "project",
    }),
  ]);
  const handoff = detectModelHandoffFromMessages(
    history,
    args.model,
    chat.provider,
  );
  const followUp = handoff.kind === "none" && hasDeliveredTurn(history);
  const linkedRepos = linkedRepoRows.map((row) => ({
    owner: row.owner,
    name: row.name,
    path: row.path,
    branchName: row.branchName,
    baseBranch: row.baseBranch,
  }));
  let prompt = buildEditPrompt({
    repo: {
      owner: repo.owner,
      name: repo.name,
      baseBranch: resolveSessionBaseBranch(session, repo),
    },
    branchName,
    message: owner.message,
    rootDirectory,
    customInstructionsBlock,
    systemPrompt: owner.repoPromptHeld ? undefined : repo.systemPrompt,
    devPort: session.devPort ?? repo.devPort,
    readableRepos,
    linkedRepos,
    followUp,
    staticInSystemPrompt: chatSystemPrompt(args.model) !== undefined,
    runtime: {
      ownerKey: sandboxOwnerKey({ kind: "session", sessionId: session._id }),
      inProject: owner.inProject,
      runsServices: sessionSandboxProfile(sessionOwner(session)).runsServices,
      prUrl: owner.prUrl,
      devCommand: session.devCommand ?? repo.devCommand,
      startupCommands: repo.startupCommands,
      backgroundCommands: repo.backgroundCommands,
      agentMemoryEnabled: repo.agentMemoryEnabled,
      askTeammatesEnabled: resolveExperimentalFlags(user).askTeammates,
    },
  });
  if (prefixBlock) {
    prompt = `${prefixBlock}\n\n${prompt}`;
  }
  prompt = joinBlocks(peopleSaid, prompt);
  const publishFailure = lastTurnPublishFailure(history);
  if (publishFailure !== undefined) {
    prompt = `Eva could not publish your branch ${branchName} after the last turn, so that work is not on GitHub yet. Fix the sandbox checkout first, then continue. Error: ${publishFailure}\n\n${prompt}`;
  }
  prompt = await prependModelHandoffContext(ctx, chat._id, handoff, prompt);
  return { prompt, branchName, coordinatorContext: owner.coordinatorContext };
}
