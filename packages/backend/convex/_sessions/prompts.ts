import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import {
  buildAgentMemoryBlock,
  buildLinkedReposSection,
  buildReadableReposBlock,
  buildRootDirectoryInstruction,
  buildSystemPromptBlock,
  CHAT_LINKS_INSTRUCTION,
  CHAT_LOG_INSTRUCTION,
  CHAT_UI_INSTRUCTION,
  MANAGER_AVE_INSTRUCTION,
  REPLY_STYLE_INSTRUCTION,
  VISUAL_CHANGE_INSTRUCTION,
} from "../prompts";
import type { LinkedRepoPromptRow } from "../prompts";
import { stripMentionTokens } from "../_mentions/resolveDocMentions";
import { previewConsoleSessionName } from "../_pty/consoleSessionName";
import { getAIModelProvider } from "../_validators/aiModels";
import { PRIMARY_REPO_DIR } from "../_sandbox_runtime/workspaceLayout";
import { fingerprint } from "./coordinatorContext";
import { PEOPLE_MESSAGES_INSTRUCTION } from "./quietMessages";

export interface ChatRuntimeFacts {
  ownerKey: string;
  inProject?: boolean;
  runsServices: boolean;
  prUrl?: string;
  prMergedBeforeBranch?: boolean;
  devCommand?: string;
  startupCommands?: readonly string[];
  backgroundCommands?: readonly string[];
  agentMemoryEnabled?: boolean;
  askTeammatesEnabled?: boolean;
}

const PR_WATCH_INSTRUCTION = ` Eva watches each PR linked to this chat from the moment it opens and wakes this chat when its checks fail, a reviewer or review bot comments, or it conflicts; \`watch_pull_request\` restarts an ended watch and \`unwatch_pull_request\` stops it;`;

const ASK_TEAMMATES_INSTRUCTION = `
- Design / product / role questions: call \`list_work_profiles\` then \`ask_teammate\` with \`context\` (what we are building, why this call matters, constraints). Do not dump those only in this chat. The tool is non-blocking — finish the turn after asking.`;

function commandList(commands: readonly string[] | undefined): string {
  if (commands === undefined || commands.length === 0) return "none";
  return commands.map((command) => `\`${command}\``).join(", ");
}

function devServerLines(
  runtime: ChatRuntimeFacts,
  consoleSession: string,
  devPortText: string,
): string {
  return `- Dev server: \`${runtime.devCommand ?? "auto-detected"}\` on port ${devPortText}. Startup commands: ${commandList(runtime.startupCommands)}. Background commands: ${commandList(runtime.backgroundCommands)}.
- Dev server logs: \`tmux capture-pane -p -S -200 -t ${consoleSession}\` (the Preview Console). Read them before concluding the app is broken. To start or restart it, call eva MCP \`start_dev_server\` (\`restart: true\` to relaunch) — never kill it or launch your own. A dead daemon (e.g. a database or worker process) comes back with \`restart_background_commands\`; \`rerun_startup_commands\` reseeds and may reset local data, so ask first.
`;
}

const PROJECT_PREVIEW_SECTION = `

## App preview (project preview sandbox):
Your sandbox never runs the app: it is too small, and a dev server here starves your own turn. Never start a dev server, background command or startup command in it. The app runs in the project preview sandbox: start it with eva MCP \`start_project_preview\`, run a command there with \`run_project_preview_command\`, read its logs with \`get_project_preview_logs\` and relaunch its background commands with \`restart_project_preview\`. When someone asks you to run, test or sign in to the app, use that sandbox. For a preview link, paste only the \`previewUrl\` from eva MCP \`get_preview_url\`; never share a URL of your own sandbox.`;

const MERGED_DURING_TURN_INSTRUCTION = ` If GitHub shows that the PR of this branch is already merged, a push no longer reaches it: put the new work on a side branch from the latest base, push it, run \`gh pr create\` yourself and link that PR.`;

function buildChatRuntimeSection(
  runtime: ChatRuntimeFacts,
  branchName: string,
  devPortText: string,
): string {
  const consoleSession = previewConsoleSessionName(runtime.ownerKey);
  const prLine = runtime.prUrl
    ? runtime.prMergedBeforeBranch === true
      ? `- Pull request: ${runtime.prUrl} is merged. Eva started the new branch "${branchName}" for this chat from the latest base, pushes it after your turn and opens a new PR. Do the new work on this branch, not on a side branch, and tell the user that it comes in a new PR.`
      : `- Pull request: ${runtime.prUrl}. Eva pushes "${branchName}" after your turn, which updates it.${MERGED_DURING_TURN_INSTRUCTION}`
    : `- Pull request: none yet. Eva pushes "${branchName}" after your turn and opens the PR through its own flow.`;
  const standaloneControls =
    runtime.inProject === true
      ? ""
      : ` \`propose_session\` when the user asks for work unrelated to this chat, or a follow-up is a task of its own — it shows a "New session / Do it here" card, so do not start that work or call \`launch_session\` or \`create_session\` for it yourself; \`create_routine\` when the user asks for something that repeats in this chat;`;
  return `

## This chat (from Eva):
${prLine} When the user asks you to open or merge a PR, push and run \`gh pr create\` yourself; Eva reuses a PR that is already open. A chat can hold several PRs: open an extra one from a side branch named \`${branchName}-<short-slug>\`. Eva links PRs from this branch or that prefix to this chat; a PR from any other branch name is not linked.
${runtime.runsServices ? devServerLines(runtime, consoleSession, devPortText) : ""}- Eva controls (eva MCP): \`get_chat_context\` (this chat's PR, branch, linked repos, dev config, tabs); \`list_env_vars\` (names only) and \`request_env_var\` to ask the user for a missing secret — never ask them to paste one in chat; \`set_preview_path\` to point the user's Preview tab at a route you built; \`notify_user\` for an in-app notification when you finish or are blocked; \`notify_teammate\` when the user asks you to tag, tell or ask another person — a name in your reply or a Linear tag sends them nothing in Eva, so say who you notified and who you could not;${standaloneControls}${PR_WATCH_INSTRUCTION} queued follow-ups via \`list_queued_messages\`, \`edit_queued_message\`, \`reorder_queued_messages\`; repo-wide custom tabs via the \`*_app_tab\` tools (ask before adding or removing one).
- Deleting anything through eva MCP (tasks, automations, artifacts, docs) needs the user's explicit yes in chat first. Ask, wait for the answer, then pass \`confirmed: true\`.`;
}

type DigestEntry = { isUser: boolean; line: string };
type DigestMessage = { role: string; content: string; isSystemAlert?: boolean };
type DigestOptions = { totalBudget: number; entryCap: number };

const TITLE_DIGEST_DEFAULTS: DigestOptions = {
  totalBudget: 8_000,
  entryCap: 1_200,
};

export function buildTitleDigest(
  messages: DigestMessage[],
  opts: DigestOptions = TITLE_DIGEST_DEFAULTS,
): string {
  const entries: DigestEntry[] = [];
  for (const message of messages) {
    if (message.isSystemAlert === true) continue;
    const text = stripMentionTokens(message.content)
      .slice(0, opts.entryCap)
      .trim();
    if (!text) continue;
    const isUser = message.role === "user";
    entries.push({ isUser, line: `${isUser ? "USER" : "ASSISTANT"}: ${text}` });
  }

  const pinnedIndex = entries.findIndex((entry) => entry.isUser);
  const kept = new Set<number>();
  let used = 0;
  if (pinnedIndex !== -1) {
    kept.add(pinnedIndex);
    used = entries[pinnedIndex].line.length;
  }

  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (kept.has(index)) continue;
    const cost = entries[index].line.length + (kept.size > 0 ? 2 : 0);
    if (used + cost > opts.totalBudget) break;
    kept.add(index);
    used += cost;
  }

  return entries
    .filter((_, index) => kept.has(index))
    .map((entry) => entry.line)
    .join("\n\n");
}

const CHAT_STATIC_INSTRUCTIONS = `

## Browser, recordings and screenshots:
Before you use the browser, or when the user asks for a recording, walkthrough video or screenshot, load the \`eva-capture\` skill and follow it. Files left in \`${PRIMARY_REPO_DIR}/recordings/\` or \`${PRIMARY_REPO_DIR}/screenshots/\` when the turn ends are posted to the chat.${CHAT_LOG_INSTRUCTION}${CHAT_UI_INSTRUCTION}${CHAT_LINKS_INSTRUCTION}${MANAGER_AVE_INSTRUCTION}${REPLY_STYLE_INSTRUCTION}${VISUAL_CHANGE_INSTRUCTION}${PEOPLE_MESSAGES_INSTRUCTION}`;

export function chatSystemPrompt(model: string): string | undefined {
  return getAIModelProvider(model) === "claude"
    ? CHAT_STATIC_INSTRUCTIONS.trim()
    : undefined;
}

type PlatformInstructionArgs = {
  branchName: string;
  devPort?: number;
  staticInSystemPrompt?: boolean;
  runtime?: ChatRuntimeFacts;
};

function platformInstructions({
  branchName,
  devPort,
  staticInSystemPrompt = false,
  runtime,
}: PlatformInstructionArgs): {
  appSections: string;
  sessionRules: string;
  reference: string;
} {
  const devPortText =
    devPort !== undefined ? String(devPort) : "its configured dev port";
  const devServerSection =
    runtime?.runsServices === false
      ? PROJECT_PREVIEW_SECTION
      : `

## App dev server (managed by Eva):
Eva runs the app dev server in the Preview Console (tmux) on port ${devPortText}, but it does not start it with the sandbox. It starts when the user opens the Preview tab or preview link, or when you call eva MCP \`start_dev_server\` or \`get_preview_url\`. You may start it at any time. When the user's message implies the running app (a UI change to check, a screenshot or recording, "show me", "test it", a bug to reproduce in the app), call \`start_dev_server\` at the start of your turn so it compiles while you work. Before you run, curl or browse the app, call \`start_dev_server\` (it does nothing if the server already runs). A cold compile takes 1-2 minutes, so retry \`curl -sf http://localhost:${devPortText}\` for up to ~2 minutes before concluding anything. NEVER start your own dev server — a second instance has caused out-of-memory crashes on this VM. If the port still serves nothing after ~2 minutes, read \`get_dev_server_logs\` and say so in your reply.

## Preview link (the app has one):
The dev server is reachable from outside the sandbox, and opening the link starts it. When the user asks for "the link", "the preview", "the URL", or to open something you built, call eva MCP \`get_preview_url\` — with no arguments it answers for this chat, and \`path\` points it at a route ("/demo/referral-portal"). Paste the \`previewUrl\` it returns. Never reply that no link exists, and never guess a staging or production address for unmerged work: the branch is not deployed, but this sandbox serves it. The link needs an Eva login and dies with the sandbox, so say that rather than presenting it as a public address.`;
  const runtimeSection = runtime
    ? buildChatRuntimeSection(runtime, branchName, devPortText)
    : "";
  return {
    appSections: `${devServerSection}${runtimeSection}`,
    sessionRules: `
- To ship this chat's work as a separate PR that merges on its own, load the \`eva-extract-pr\` skill first.
- Questions only: answer without unnecessary edits. No build/lint/test unless asked.${runtime?.askTeammatesEnabled === true ? ASK_TEAMMATES_INSTRUCTION : ""}`,
    reference: `${buildAgentMemoryBlock(runtime?.agentMemoryEnabled)}${staticInSystemPrompt ? "" : CHAT_STATIC_INSTRUCTIONS}`,
  };
}

/**
 * Identifies the Eva instructions a chat holds, so a follow-up repeats them
 * only when they changed. The PR link is left out: it appears after the first
 * turn of almost every chat and is no reason to send everything again.
 */
export function platformInstructionsHash(args: PlatformInstructionArgs): string {
  const { appSections, sessionRules, reference } = platformInstructions({
    ...args,
    runtime: args.runtime && {
      ...args.runtime,
      prUrl: undefined,
      prMergedBeforeBranch: undefined,
    },
  });
  return fingerprint(`${appSections}\n${sessionRules}\n${reference}`);
}

const REPLY_SIZE_REMINDER = `

Your reply, unless the user asks for detail: the answer first, in plain words, then stop. At most 40 words for a quick question, 100 for an explanation, opinion or finished change, 150 for a plan. Leave out edge cases, internals and what you checked: the user can ask.
When the user asks if a change is right or live, the 40 words do not apply: give one short line for each change made in this chat, not only the last one, with its status. When they ask what is left or if the work is done, list only what is still open.
A question you ask must make sense to a person who reads only that question: no "this", "it" or name you made up. Say in it what the user would see with each answer.`;

export function buildEditPrompt({
  repo,
  branchName,
  message,
  rootDirectory,
  customInstructionsBlock,
  systemPrompt,
  devPort,
  readableRepos = [],
  linkedRepos = [],
  followUp = false,
  instructionsHeld = false,
  platformHeld = false,
  staticInSystemPrompt = false,
  runtime,
}: {
  repo: { owner: string; name: string; baseBranch?: string };
  branchName: string;
  message: string;
  rootDirectory: string;
  customInstructionsBlock: string;
  systemPrompt?: string;
  devPort?: number;
  readableRepos?: ReadonlyArray<{ owner: string; name: string }>;
  linkedRepos?: LinkedRepoPromptRow[];
  followUp?: boolean;
  instructionsHeld?: boolean;
  platformHeld?: boolean;
  staticInSystemPrompt?: boolean;
  runtime?: ChatRuntimeFacts;
}): string {
  const baseBranch = repo.baseBranch ?? FALLBACK_GIT_BASE_BRANCH;
  const guardRails = `Eva session (${repo.owner}/${repo.name}, branch "${branchName}"):
- Do all work on "${branchName}". Do not commit or push to "${baseBranch}" unless the user asks for that explicitly. Fetching/merging/rebasing/pulling from "${baseBranch}" into this branch is allowed when the user asks.`;
  const linkedReposSection = buildLinkedReposSection(
    { owner: repo.owner, name: repo.name, branchName },
    linkedRepos,
  );
  const ownedInstructions = (readableReposBlock: string) =>
    `${linkedReposSection}${customInstructionsBlock}${buildSystemPromptBlock(systemPrompt)}${readableReposBlock}${buildRootDirectoryInstruction(rootDirectory)}`;
  const { appSections, sessionRules, reference } = platformInstructions({
    branchName,
    devPort,
    staticInSystemPrompt,
    runtime,
  });
  if (followUp) {
    const settingsNames =
      "your Role style, Custom Instructions and the repo System Prompt";
    const heldLine = platformHeld
      ? `The full Eva session instructions from earlier in this conversation still apply${instructionsHeld ? `, including ${settingsNames}, which have not changed` : ""}.`
      : `The app, chat and session rules in this message are current: they replace the copies earlier in this conversation.${instructionsHeld ? ` Still in force, unchanged: ${settingsNames}.` : ""}`;
    return `${message}${platformHeld ? "" : appSections}

${guardRails}${platformHeld ? "" : sessionRules}
- Never commit images/video or \`plan.md\`. Eva opens this branch's PR after your turn; run \`gh pr create\` yourself only when the user asks you to open or merge one.${runtime?.prMergedBeforeBranch === true ? "" : MERGED_DURING_TURN_INSTRUCTION} ${heldLine}${platformHeld ? "" : reference}${instructionsHeld ? linkedReposSection : ownedInstructions("")}${REPLY_SIZE_REMINDER}`;
  }
  return `${message}${appSections}

${guardRails}${sessionRules}
- Never commit images/video or \`plan.md\`.${reference}${ownedInstructions(buildReadableReposBlock(readableRepos))}${REPLY_SIZE_REMINDER}`;
}
