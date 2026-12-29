import { buildAveTurnPrompt } from "../_ave/prompt";
import { buildComputerTurnPrompt, COMPUTER_RULES } from "../_computers/prompt";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { entityVisible } from "../numId";
import { resolveSessionBaseBranch } from "./baseBranch";
import { loadTaskBaseBranch } from "../_agentTasks/resolveBaseBranch";
import {
  buildEditPrompt,
  chatSystemPrompt,
  platformInstructionsHash,
  type ChatRuntimeFacts,
} from "./prompts";
import { memoryIsInAnotherSandbox } from "../_chat/turnStore";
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
import { sessionOwner, sessionSandboxProfile } from "./owner";
import { coordinatorProjectId, asWorkSession } from "./record";
import { lastTurnPublishFailure } from "./resultTarget";
import { peopleSaidBlock } from "./quietMessages";
import { COORDINATOR_RULES, sessionSystemPrompt } from "./coordinatorRules";
import {
  childContextBlocks,
  coordinatorContextBlocks,
  fingerprint,
  heldContext,
  type HeldContext,
} from "./coordinatorContext";
import { getAIModelProvider } from "../_validators/aiModels";
import { formatInTimeZone } from "@eva/shared/timeZone";
import { ledgerPromptBlock } from "../_projects/ledger";
import {
  formatProjectTaskTable,
  loadProjectTaskRows,
} from "../_projects/taskTable";

export const SESSION_TOOLS = "Read,Write,Edit,Bash,Glob,Grep,Skill";

type WorkContextFields = {
  title: string;
  description?: string;
  tags?: string[];
  numId?: number;
  workStatus: string;
};

function withWorkContext(work: WorkContextFields, message: string): string {
  const numberLabel = work.numId !== undefined ? `#${work.numId} ` : "";
  const descriptionBlock = work.description
    ? `\nSession description:\n${work.description}`
    : "";
  const tagsLine =
    work.tags && work.tags.length > 0 ? `\nTags: ${work.tags.join(", ")}` : "";
  return `In the sandbox for session ${numberLabel}"${work.title}" (status: ${work.workStatus})${tagsLine}${descriptionBlock}

${message}`;
}

export const SESSION_BRIEF_HELD_LINE =
  "Session description unchanged since your last turn: use the copy earlier in this conversation. It comes back in full after a context compaction.";

export function workSessionPrompt(
  work: WorkContextFields,
  message: string,
  held?: HeldContext,
): { message: string; taskBriefHash: string } {
  const brief = work.description?.trim() ?? "";
  const taskBriefHash = fingerprint(brief);
  const briefInMessage = brief !== "" && message.includes(brief);
  const briefHeld = brief !== "" && held?.taskBriefHash === taskBriefHash;
  return {
    message: withWorkContext(
      briefInMessage || briefHeld ? { ...work, description: undefined } : work,
      briefHeld && !briefInMessage ? `${SESSION_BRIEF_HELD_LINE}\n\n${message}` : message,
    ),
    taskBriefHash,
  };
}

function newSandboxNote(lost: string): string {
  return `Note from Eva: this chat continues in a new sandbox, because the files of the old one were deleted. You have no memory of the earlier messages. ${lost} Before you act on the message below, read what was said: call eva MCP \`read_chat_log\`, then \`get_agent_state\` with \`transcriptTail\` 50 and no \`id\`.`;
}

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

export const REPORT_KIND_RULE =
  'kind "report" is for information only: the session keeps working and no answer is needed.';
export const ASK_KIND_RULE =
  'When blocked or in need of a decision from the coordinator or a person (CI down, merge not possible, missing access, unclear scope), use kind "ask", then stop and end your turn: the answer starts your next run. An ask states the goal of the session, what you tried and the exact decision needed, so the coordinator can relay it with context.';

function projectSessionRules(prBase: string): string {
  return `This session is one part of a project. The project's coordinator plans the work and other sessions run beside this one, each on its own branch and PR to ${prBase}.
- Do only this session's work. Keep your change safe to merge alone.
- Read sibling sessions, docs and the summary with list_agents (scope "project"), list_eva_docs and list_artifacts (scope "project") and read_chat_log. Never change a sibling's work.
- ${REPORT_KIND_RULE}
- ${ASK_KIND_RULE}
- When the brief or the coordinator tells you to merge after CI, finish those steps in the same turn before you end it: mark the PR ready, watch the checks, fix failures, then merge into ${prBase}. End the turn early only to send an ask. Without that instruction, do not merge: the coordinator asks the person first.
- If ${prBase} moved and your branch conflicts, merge origin/${prBase} into your branch and fix the conflicts yourself. Do not rebase: Eva would have to force-push.
- A message after your PR merged reopens this session: it starts from the latest ${prBase} on a new branch, and Eva opens a new PR.
- If this session spans several repos (a "Linked repositories" list), Eva opens one PR per repo after your run and puts the session description, with its merge order, in each PR body. Keep each repo's change safe to merge in that order. If the order changes, say so in your reply and report it to the coordinator.`;
}

export async function projectSessionBlock(
  ctx: QueryCtx,
  project: Pick<Doc<"projects">, "title" | "description" | "summaryDocId">,
  prBase: string,
  repoPrompt: string,
  held: HeldContext | undefined,
): Promise<{ text: string; repoPromptHeld: boolean; current: HeldContext }> {
  const context = childContextBlocks(
    {
      rules: projectSessionRules(prBase),
      brief: await projectBriefBlock(ctx, project),
      repoPrompt,
    },
    held,
    project.summaryDocId,
  );
  return {
    text: joinBlocks(
      `This session is part of project "${project.title}".`,
      ...context.text,
    ),
    repoPromptHeld: context.repoPromptHeld,
    current: context.current,
  };
}

function coordinatorBranchRules(projectBranch: string, baseBranch: string): string {
  return `Branches: every session of this project opens its PR to the project branch ${projectBranch}, made from ${baseBranch}. CI runs on those PRs when the repo has it.
- Merging a session's PR into ${projectBranch} follows the person's choice: when they asked for merge after CI, tell the session in its brief; otherwise ask the person before a session merges.
- Never merge ${projectBranch} into ${baseBranch} unless the person asks.`;
}

const NO_PROJECT_BRANCH_RULE = `Branches: this project has no project branch, so the project's session PRs target the base branch and the preview never gets their changes. When the person asks for the preview, call use_project_branch first, then start_project_preview (or restart_project_preview when it already runs).`;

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
  held?: HeldContext;
}> {
  const { session, message } = args;
  const held = args.resendContext
    ? undefined
    : await heldContext(ctx, args.chat, args.model);
  const work = asWorkSession(session);
  if (work && (work.projectId !== undefined || work.description !== undefined)) {
    const project = work.projectId ? await ctx.db.get(work.projectId) : null;
    const turn = workSessionPrompt(work, message, held);
    const projectBlock = project
      ? await projectSessionBlock(
          ctx,
          project,
          await loadTaskBaseBranch(ctx.db, work),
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
        getAIModelProvider(args.model) === "claude"
          ? { ...projectBlock?.current, taskBriefHash: turn.taskBriefHash }
          : undefined,
      prUrl: work.prUrl,
      inProject: project !== null,
      held,
    };
  }
  const projectId = coordinatorProjectId(session);
  const project = projectId ? await ctx.db.get(projectId) : null;
  if (project) {
    const timeZone = project.timeZone ?? "UTC";
    const context = coordinatorContextBlocks(
      {
        summary: joinBlocks(
          ...(await Promise.all([
            projectBriefBlock(ctx, project),
            ledgerPromptBlock(ctx, project),
          ])),
        ),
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
      held,
    };
  }
  return { message, prUrl: session.prUrl, inProject: false, held };
}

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
  const message = prefixBlock ? `${prefixBlock}\n\n${resolvedMessage}` : resolvedMessage;
  const memoryLost = await memoryIsInAnotherSandbox(ctx, chat._id, session.sandboxId);
  if (session.controlsComputer === true) {
    const [computer, history] = await Promise.all([
      session.computerId ? ctx.db.get(session.computerId) : null,
      readHandoffHistory(ctx, chat._id, { kind: "prompt", incomingModel: args.model }),
    ]);
    const prompt = joinBlocks(
      memoryLost ? newSandboxNote("Your notes and scripts in `/tmp/repo` are gone.") : "",
      buildComputerTurnPrompt({
        computer,
        rules: sessionSystemPrompt(args.model, "computer") === undefined ? COMPUTER_RULES : undefined,
        user,
        message,
      }),
    );
    const handoff = detectModelHandoffFromMessages(history, args.model, chat.provider);
    return { prompt: await prependModelHandoffContext(ctx, chat._id, handoff, prompt), branchName };
  }
  if (sessionOwner(session).kind === "ave") {
    return {
      prompt: buildAveTurnPrompt({
        now: new Date(),
        user: {
          name:
            user?.fullName ??
            ([user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
              undefined),
          isAdmin: user?.isAdmin === true,
        },
        role: user?.role ?? undefined,
        customInstructions: user?.customInstructions ?? undefined,
        message,
      }),
      branchName,
    };
  }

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
      resendContext: args.resendContext === true || memoryLost,
      repoSystemPrompt: repo.systemPrompt ?? "",
    }),
    readHandoffHistory(ctx, chat._id, {
      kind: "prompt",
      incomingModel: args.model,
    }),
    peopleSaidBlock(ctx, chat._id, {
      withMessageIds: sessionOwner(session).kind === "project",
    }),
  ]);
  const handoff = detectModelHandoffFromMessages(
    history,
    args.model,
    chat.provider,
  );
  const followUp =
    !memoryLost && handoff.kind === "none" && hasDeliveredTurn(history);
  const instructionsHash = fingerprint(
    `${customInstructionsBlock}\n${repo.systemPrompt ?? ""}\n${rootDirectory}`,
  );
  const instructionsHeld =
    followUp && owner.held?.instructionsHash === instructionsHash;
  const runtime: ChatRuntimeFacts = {
    ownerKey: sandboxOwnerKey({ kind: "session", sessionId: session._id }),
    inProject: owner.inProject,
    runsServices: sessionSandboxProfile(sessionOwner(session)).runsServices,
    prUrl: owner.prUrl,
    devCommand: session.devCommand ?? repo.devCommand,
    startupCommands: repo.startupCommands,
    backgroundCommands: repo.backgroundCommands,
    agentMemoryEnabled: repo.agentMemoryEnabled,
    askTeammatesEnabled: resolveExperimentalFlags(user).askTeammates,
  };
  const platform = {
    branchName,
    devPort: session.devPort ?? repo.devPort,
    staticInSystemPrompt: chatSystemPrompt(args.model) !== undefined,
    runtime,
  };
  const platformHash = platformInstructionsHash(platform);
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
    ...platform,
    message: owner.message,
    rootDirectory,
    customInstructionsBlock,
    systemPrompt: owner.repoPromptHeld ? undefined : repo.systemPrompt,
    readableRepos,
    linkedRepos,
    followUp,
    instructionsHeld,
    platformHeld: owner.held?.platformHash === platformHash,
  });
  if (prefixBlock) {
    prompt = `${prefixBlock}\n\n${prompt}`;
  }
  prompt = joinBlocks(peopleSaid, prompt);
  const publishFailure = lastTurnPublishFailure(history);
  if (memoryLost) {
    prompt = joinBlocks(
      newSandboxNote(
        `Work that was not pushed is gone: \`git log\` on ${branchName} shows what is left.`,
      ),
      prompt,
    );
  } else if (publishFailure !== undefined) {
    prompt = `Eva could not publish your branch ${branchName} after the last turn, so that work is not on GitHub yet. Fix the sandbox checkout first, then continue. Error: ${publishFailure}\n\n${prompt}`;
  }
  prompt = await prependModelHandoffContext(ctx, chat._id, handoff, prompt);
  return {
    prompt,
    branchName,
    coordinatorContext:
      getAIModelProvider(args.model) === "claude"
        ? { ...owner.coordinatorContext, instructionsHash, platformHash }
        : { platformHash },
  };
}
