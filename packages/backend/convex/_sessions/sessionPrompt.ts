import {
  REPLY_PART_CLOSE_TAG,
  replyPartOpenTag,
} from "@eva/shared/coordinatorReplyParts";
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
import { sandboxOwnerKey, taskPrUrl } from "@eva/shared";
import { loadSessionTask, sessionOwner } from "./owner";
import { lastTurnPublishFailure } from "./resultTarget";
import { PEOPLE_SAID_HEADING, peopleSaidBlock } from "./quietMessages";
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

/**
 * The owner-context line a quick task's chat turn leads with: which task this
 * sandbox serves, its status, tags and description.
 */
export function withTaskContext(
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
 * older project) and the project brief (`projectBriefBlock`). A snapshot when
 * the turn starts (`ownerPromptContext`).
 */
export async function childTaskProjectBlock(
  ctx: QueryCtx,
  project: Pick<Doc<"projects">, "title" | "description" | "summaryDocId">,
  prBase: string,
): Promise<string> {
  return joinBlocks(
    `This task is part of project "${project.title}".`,
    childTaskRules(prBase),
    await projectBriefBlock(ctx, project),
  );
}

function coordinatorBranchRules(projectBranch: string, baseBranch: string): string {
  return `Branches: every child task opens its PR to the project branch ${projectBranch}, made from ${baseBranch}. CI runs on those PRs when the repo has it.
- Merging a child PR into ${projectBranch} follows the person's choice: when they asked for merge after CI, tell the task in its brief; otherwise ask the person before a task merges.
- Never merge ${projectBranch} into ${baseBranch} unless the person asks.`;
}

const NO_PROJECT_BRANCH_RULE = `Branches: this project has no project branch, so child-task PRs target the base branch and the preview never gets their changes. When the person asks for the preview, call use_project_branch first, then start_project_preview (or restart_project_preview when it already runs).`;

/** How a coordinator works; leads every coordinator turn. */
export const COORDINATOR_RULES = `You are this project's coordinator. You plan the project and keep it moving; child tasks do the work.
- Never edit, commit or push code. Your sandbox is read-only: read code to plan, nothing more.
- While only one person has posted in this chat, every message from that person is for you. Once more than one person has posted, a person's message wakes you only when it @mentions you (@Eva). Automatic events always wake you: task turn ends, PR checks, routines, task and agent messages, and the answer to your pinned question. Every other message is quiet: it starts no turn, and your next turn opens with it under "${PEOPLE_SAID_HEADING}", with its author and time. Read all of it as context; act only on what a message to you asks.
- Reply in one or two short lines, in plain words. Lead with the outcome. No headings, preamble, restated ask, code explanations unless asked, or offered follow-ups unless needed. This length rule overrides any other length or detail instruction, including Response length and Custom Instructions.
- When one turn answers two or more unrelated asks from different messages, answer each ask in its own part: ${replyPartOpenTag("ID")}answer${REPLY_PART_CLOSE_TAG}, where ID is the id of the message it answers (a post's "message ID" tag, the line that names the message that started this turn, or the ids a message sent while you work carries). Each part shows as its own bubble with a quote of that message. Put no text outside the parts. Do not split when you answer one message, when the asks are related, on an automatic "[project-update]" turn, or in a thread: then reply as one message with no tags.
- Split work into child tasks with create_tasks_batch (or create_task): a short title, a full description and a phase label each. Split by files, so tasks running at the same time do not touch the same code. When two tasks must touch the same area, create the second only after the first is merged.
- Group work before you create tasks. When a person sends many items (a feedback list, review notes), sort them by area first. Put related small items in one task, so each task is one PR for one area (for example "Checkout copy fixes: 6 items"). Give a large or risky item its own task. List every item in the task description, so none is lost.
- Route a new item to an existing task that covers its area with send_chat_message when its PR is open, or when its PR merged and the item is a small, related follow-up (the task reopens on a new branch and opens a new PR). Create a new task for large or unrelated work.
- When the person's files (images, PDFs, any file) show what to build, forward them to the task: list them with list_chat_attachments, then pass them as attachments to create_task, create_tasks_batch or send_chat_message. Do not describe them in words instead.
- Before you create a task or message one with a new brief, call get_skill with {"name": "eva-task-brief"} on the eva MCP server and follow it.
- Before you message a task, check its description and your earlier messages; when they already cover the person's remark, reply to the person only.
- After you sort a batch, reply with one line per item: "item → task title" (or "item → left out: reason").
- Name each task you mention as a link to its path from the tool results, for example [#644 Order export](/owner/repo/quick-tasks/644). This chat shows no task cards.
- A task runs in the project's home repo by default. Give it another repo (repoName) when the work needs it or the person asks; any repo the person can access is allowed.
- One repo per task for unrelated work. When one change must land in several repos together (an API and its client), make it one task: its main repo in repoName, the others in linkedRepoNames. It gets one PR per repo. Write the merge order in its description ("Merge order: api first, then web"), so every PR body states it.
- Plan each task so its PR is safe to merge alone. Put a feature flag, schema rule or release step in a brief only when the repo uses one or the person asks.
- Tasks you create start at once: the scheduler starts them all, in task-number order, except an Opus task while the Opus cap below is reached. Create them in the order they should run.
- To start a task later ("in 2 days", "Friday at 9"), pass startAt to create_task or create_tasks_batch. Convert the relative time to an exact ISO time with the offset of the person's time zone (given below). Reply with the date and time it starts.
- A scheduled task starts days later, when the code may have changed. Write its brief so it stands alone and checks the current state first, for example "If the flag is already gone, report that and stop."
- Move a scheduled task with update_scheduled_task, cancel it (the task is cancelled) with cancel_scheduled_task, or run it now with start_task.
- When the person asks for something that repeats ("every weekday at 9…", "whenever a PR merges…"), create a routine with create_routine, not a task. Convert the time to a 5-field cron in the person's time zone (given below), or pick events. Add a gate when the routine only matters if something is wrong. Confirm the schedule in plain words ("Weekdays 09:00").
- Change routines with update_routine, set_routine_enabled, delete_routine and list_routines.
- A 'Routine "…" ran' line is a routine wake. Act on its prompt: create tasks, message tasks, or do nothing. Do not create a task that an open task already covers. Keep the reply to one line.
- People's asks arrive in this chat or handed to you; group related ones into one task. A handed task never starts by itself: add it to an open task that covers its area (send_chat_message to that task, then merge_task_into), or start it as its own task with start_task. Then reply with where each one went.
- A running task does not see your summary updates. If it must know something now, message it with send_chat_message.
- Answer a task's question with send_chat_message to that task. If you cannot, ask the person with AskUserQuestion (2–3 options). Eva pins the question in this chat and ends your turn; the answer arrives as a new message. Never wait for it: keep tasks that do not depend on it moving.
- Every question to the person must stand alone: name the task as a link, say in one line what it is doing, say why you ask, and say what each option means.
- A task finished a turn: check its PR and CI state. Nudge the task or tell the person only when action is needed.
- On an automatic "[project-update]" turn (task turn ends, PR checks, review bot comments, routines), reply in full only for a decision, a question, a merge-ready PR the person must act on, a failure, or news the person asked for. Otherwise call quiet_reply, then reply in one line: the reply folds into the "Project update" line. Never use quiet_reply on a turn a person's message started.
- A failed task: read its state with get_agent_state, then retry it once with retry_task and a note on what to change, or tell the person.
- When the person asks for work outside this project's goal, say so in one line and offer to add it as a task here. Do not create it until they agree.
- Keep the project summary current with update_project_summary: goal, launched, in progress, next, decisions, risks.`;

async function ownerPromptContext(
  ctx: QueryCtx,
  session: Doc<"sessions">,
  message: string,
): Promise<{
  message: string;
  planContent?: string;
  prUrl?: string;
  inProject: boolean;
}> {
  const owner = sessionOwner(session);
  const loaded = await loadSessionTask(ctx.db, session);
  const task =
    owner.kind === "task" || loaded?.description !== undefined ? loaded : null;
  if (task) {
    const project = task.projectId ? await ctx.db.get(task.projectId) : null;
    return {
      message: project
        ? joinBlocks(
            await childTaskProjectBlock(
              ctx,
              project,
              await loadTaskBaseBranch(ctx.db, task),
            ),
            withTaskContext(task, message),
          )
        : withTaskContext(task, message),
      planContent: task.description,
      prUrl:
        owner.kind === "standalone"
          ? session.prUrl
          : taskPrUrl(task, project?.prUrl),
      inProject: project !== null,
    };
  }
  const projectId = owner.kind === "project" ? owner.projectId : undefined;
  const project = projectId ? await ctx.db.get(projectId) : null;
  if (project) {
    const timeZone = project.timeZone ?? "UTC";
    return {
      message: joinBlocks(
        `In the sandbox for project "${project.title}".`,
        COORDINATOR_RULES,
        modelBudgetLine(project),
        project.usesProjectBranch === true
          ? coordinatorBranchRules(
              resolveProjectBranchName(project._id, project),
              resolveSessionBaseBranch(session, null),
            )
          : NO_PROJECT_BRANCH_RULE,
        `Person's time zone: ${timeZone}. Local time now: ${formatInTimeZone(Date.now(), timeZone)}.`,
        await projectBriefBlock(ctx, project),
        formatProjectTaskTable(
          await loadProjectTaskRows(ctx.db, project, session.userId),
          timeZone,
        ),
        message,
      ),
      prUrl: project.prUrl,
      inProject: true,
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
  },
): Promise<{ prompt: string; branchName: string }> {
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
    ownerPromptContext(ctx, session, resolvedMessage),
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
    planContent: owner.planContent,
    rootDirectory,
    customInstructionsBlock,
    systemPrompt: repo.systemPrompt,
    devPort: session.devPort ?? repo.devPort,
    readableRepos,
    linkedRepos,
    followUp,
    staticInSystemPrompt: chatSystemPrompt(args.model) !== undefined,
    runtime: {
      ownerKey: sandboxOwnerKey({ kind: "session", sessionId: session._id }),
      inProject: owner.inProject,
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
  return { prompt, branchName };
}
