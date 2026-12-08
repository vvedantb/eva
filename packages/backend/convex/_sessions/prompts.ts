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
  PROPOSE_SESSION_FOLLOW_UP_RULE,
  COMMUNICATION_STYLE_INSTRUCTION,
  RESPONSE_LENGTH_INSTRUCTION,
  VISUAL_CHANGE_INSTRUCTION,
} from "../prompts";
import type { LinkedRepoPromptRow } from "../prompts";
import { stripMentionTokens } from "../_mentions/resolveDocMentions";
import { previewConsoleSessionName } from "../_pty/consoleSessionName";
import { getAIModelProvider } from "../_validators/aiModels";

/**
 * Facts about the chat's own runtime that Eva already knows, stated up front
 * so the agent does not have to rediscover (or guess) them each turn.
 */
export interface ChatRuntimeFacts {
  ownerKey: string;
  inProject?: boolean;
  prUrl?: string;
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

function buildChatRuntimeSection(
  runtime: ChatRuntimeFacts,
  branchName: string,
  devPortText: string,
): string {
  const consoleSession = previewConsoleSessionName(runtime.ownerKey);
  const prLine = runtime.prUrl
    ? `- Pull request: ${runtime.prUrl}. Eva pushes "${branchName}" after your turn, which updates it.`
    : `- Pull request: none yet. Eva pushes "${branchName}" after your turn and opens the PR through its own flow.`;
  const proposeSessionControl =
    runtime.inProject === true
      ? ""
      : ` \`propose_session\` when the user asks for work unrelated to this chat, or a follow-up is a task of its own — it shows a "New session / Do it here" card, so do not start that work or call \`create_session\` for it yourself;`;
  const proposeSessionFollowUp =
    runtime.inProject === true ? "" : `\n- ${PROPOSE_SESSION_FOLLOW_UP_RULE}`;
  return `

## This chat (from Eva):
${prLine} Never run \`gh pr create\` for this branch — Eva opens its PR. A chat can hold several PRs: to open another one yourself, push a side branch named \`${branchName}-<short-slug>\` and open the PR from it, and Eva links it to this chat. A PR from any other branch name is not linked.
- Dev server: \`${runtime.devCommand ?? "auto-detected from package.json"}\` on port ${devPortText}. Startup commands: ${commandList(runtime.startupCommands)}. Background commands: ${commandList(runtime.backgroundCommands)}.
- Dev server logs: \`tmux capture-pane -p -S -200 -t ${consoleSession}\` (the Preview Console). Read them before concluding the app is broken. To start or restart it, call eva MCP \`start_dev_server\` (\`restart: true\` to relaunch) — never kill it or launch your own. A dead daemon (e.g. \`convex dev\`) comes back with \`restart_background_commands\`; \`rerun_startup_commands\` reseeds and may reset local data, so ask first.
- Eva controls (eva MCP): \`get_chat_context\` (this chat's PR, branch, linked repos, dev config, tabs); \`list_env_vars\` (names only) and \`request_env_var\` to ask the user for a missing secret — never ask them to paste one in chat; \`set_preview_path\` to point the user's Preview tab at a route you built; \`notify_user\` for an in-app notification when you finish or are blocked;${proposeSessionControl}${PR_WATCH_INSTRUCTION} queued follow-ups via \`list_queued_messages\`, \`edit_queued_message\`, \`reorder_queued_messages\`; repo-wide custom tabs via the \`*_app_tab\` tools (ask before adding or removing one).
- Deleting anything through eva MCP (tasks, automations, artifacts, docs) needs the user's explicit yes in chat first. Ask, wait for the answer, then pass \`confirmed: true\`.${proposeSessionFollowUp}`;
}

type DigestEntry = { isUser: boolean; line: string };
type DigestMessage = { role: string; content: string; isSystemAlert?: boolean };
type DigestOptions = { totalBudget: number; entryCap: number };

const TITLE_DIGEST_DEFAULTS: DigestOptions = {
  totalBudget: 8_000,
  entryCap: 1_200,
};

/**
 * Builds a chronological conversation digest for re-titling a session. The
 * first user message is always kept (it states the original ask); the rest is
 * filled newest-first until the character budget is spent, so a long session
 * reads as "what was asked" plus "where it ended up". System alerts and empty
 * rows are skipped; every entry is capped.
 */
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

## Shared Browser (user-visible):
For browser verification or browsing the running app so the user can watch live:
1. Call eva MCP \`browser_start\` (starts the shared desktop Chrome with CDP on 9222).
2. Run \`agent-browser connect 9222\` once; all further agent-browser commands drive that Chrome.
3. Call \`browser_lock\` before interacting, \`browser_unlock\` when done.
4. Skip \`set viewport\` in this mode (Chrome is already 1920×1080).
If \`browser_start\` fails or is unavailable, fall back to plain headless agent-browser (current behavior).

## Recordings / screenshots in chat (required):
When the user asks for a recording, walkthrough video, or screenshot:
1. Write the file under \`/tmp/repo/recordings/\` (video: \`agent-browser record start /tmp/repo/recordings/<name>.webm\` … \`record stop\`) or \`/tmp/repo/screenshots/\` (stills). Chat captions each file with its name, so name it for what it shows (e.g. \`empty-box-page.png\`). ALWAYS pass absolute paths — relative paths resolve against the agent-browser daemon's cwd, not your shell's. A few seconds after \`record start\`, verify the .webm exists and is growing (\`ls -la /tmp/repo/recordings/\`); a missing/0-byte file means recording is broken (usually no ffmpeg) — do not retry-loop, capture screenshots instead and tell the user.
2. Those two folders are DELIVERABLE-ONLY: every file still in them when the turn ends is uploaded and posted into the chat. Save working captures — page-state checks, login verification, "did my change render" screenshots — to \`/tmp/checks/\` instead, never to the deliverable folders. When you finish, the deliverable folders must contain exactly what the user asked for and nothing else.
3. Leave the deliverable files on disk when you finish the turn. Eva uploads them to Convex storage and renders them in chat with the video player (speed controls). Do not paste a URL instead. After posting, Eva moves each file into \`.posted/\` inside the same folder (e.g. \`/tmp/repo/screenshots/.posted/\`) — reuse those copies in later turns instead of recapturing. Never delete \`.posted/\`; copying a file from it back into the deliverable folder posts it to chat again.
4. Never use \`create_artifact\` (or any /artifacts/… link) for these captures — artifacts are for HTML docs, not session walkthrough media.
5. Never use \`pkill -f\`, \`pgrep -f\`, \`killall\`, or another broad command-line match to clean up ffmpeg, Chrome, or recording processes. The recording instructions are present in the parent agent's command line, so a broad match can terminate this turn. Stop recordings with \`agent-browser record stop\`. If you manually start a process, capture its exact PID when launching it and only stop that PID.
6. For "each" or "all features" requests, first make a checklist naming every feature, then create one isolated deliverable per checklist item unless the user asks for a combined walkthrough. Do not finish until every checklist item has a non-empty file in the deliverable folder.
7. A status update such as "recording now" is not a final answer. Finish the captures before replying, then list which attached file demonstrates each feature. If capture is impossible, report the concrete failure instead of promising future work.
8. To embed a capture in a PR comment or Linear issue (GitHub/Linear cannot see chat attachments): eva MCP \`upload_media\` → curl the file to the returned uploadUrl → \`get_media_url\` for a permanent public link. Captures posted in earlier turns are still on disk under \`.posted/\` — upload those instead of recapturing.${CHAT_LOG_INSTRUCTION}${CHAT_UI_INSTRUCTION}${CHAT_LINKS_INSTRUCTION}${MANAGER_AVE_INSTRUCTION}${RESPONSE_LENGTH_INSTRUCTION}${COMMUNICATION_STYLE_INSTRUCTION}${VISUAL_CHANGE_INSTRUCTION}`;

/**
 * The launch-time system prompt for a session chat's agent. Only Claude takes
 * one natively: the others prepend `SYSTEM_PROMPT` to every turn's message,
 * which would undo the first-turn-only saving.
 */
export function chatSystemPrompt(model: string): string | undefined {
  return getAIModelProvider(model) === "claude"
    ? CHAT_STATIC_INSTRUCTIONS.trim()
    : undefined;
}

/** Eva-specific session constraints; exploration is left to the claude_code factory preset. */
export function buildEditPrompt({
  repo,
  branchName,
  message,
  rootDirectory,
  customInstructionsBlock,
  systemPrompt,
  devPort,
  planContent = "",
  readableRepos = [],
  linkedRepos = [],
  followUp = false,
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
  planContent?: string;
  readableRepos?: ReadonlyArray<{ owner: string; name: string }>;
  linkedRepos?: LinkedRepoPromptRow[];
  followUp?: boolean;
  staticInSystemPrompt?: boolean;
  runtime?: ChatRuntimeFacts;
}): string {
  const commitMessage = message.slice(0, 50).replace(/"/g, '\\"');
  const baseBranch = repo.baseBranch ?? FALLBACK_GIT_BASE_BRANCH;
  const planContext = planContent ? `\n\nContext:\n${planContent}` : "";
  const devPortText =
    devPort !== undefined ? String(devPort) : "its configured dev port";
  const devServerSection = `

## App dev server (managed by Eva):
Eva runs the app dev server in the Preview Console (tmux) on port ${devPortText}, but it does not start it with the sandbox. It starts when the user opens the Preview tab or preview link, or when you call eva MCP \`start_dev_server\` or \`get_preview_url\`. You may start it at any time. When the user's message implies the running app (a UI change to check, a screenshot or recording, "show me", "test it", a bug to reproduce in the app), call \`start_dev_server\` at the start of your turn so it compiles while you work. Before you run, curl or browse the app, call \`start_dev_server\` (it does nothing if the server already runs). A cold compile takes 1-2 minutes, so retry \`curl -sf http://localhost:${devPortText}\` for up to ~2 minutes before concluding anything. NEVER start your own dev server — a second instance has caused out-of-memory crashes on this VM. If the port still serves nothing after ~2 minutes, read \`get_dev_server_logs\` and say so in your reply.

## Preview link (the app has one):
The dev server is reachable from outside the sandbox, and opening the link starts it. When the user asks for "the link", "the preview", "the URL", or to open something you built, call eva MCP \`get_preview_url\` — with no arguments it answers for this chat, and \`path\` points it at a route ("/demo/referral-portal"). Paste the \`previewUrl\` it returns. Never reply that no link exists, and never guess a staging or production address for unmerged work: the branch is not deployed, but this sandbox serves it. The link needs an Eva login and dies with the sandbox, so say that rather than presenting it as a public address.`;
  const guardRails = `Eva session (${repo.owner}/${repo.name}, branch "${branchName}"):
- Do all work on "${branchName}". Do not commit or push to "${baseBranch}" or main unless the user asks for that explicitly. Fetching/merging/rebasing/pulling from "${baseBranch}" into this branch is allowed when the user asks.
- If you change code: \`git add -A -- ':!*.png' ... ':!recordings/' ':!plan.md' && git diff --cached --quiet || git commit -m "task: ${commitMessage}"\``;
  const ownedInstructions = (readableReposBlock: string) =>
    `${buildLinkedReposSection({ owner: repo.owner, name: repo.name, branchName }, linkedRepos, commitMessage)}${customInstructionsBlock}${buildSystemPromptBlock(systemPrompt)}${readableReposBlock}${buildRootDirectoryInstruction(rootDirectory)}`;
  if (followUp) {
    return `${message}${planContext}

${guardRails}
- Never commit images/video or \`plan.md\`. Never run \`gh pr create\` for this branch. The full Eva session instructions from earlier in this conversation still apply.${ownedInstructions("")}`;
  }
  const runtimeSection = runtime
    ? buildChatRuntimeSection(runtime, branchName, devPortText)
    : "";
  return `${message}${planContext}${devServerSection}${runtimeSection}

${guardRails}
- Duplicate/extract PR (when the user asks to ship this session's work as a separate PR that merges independently): never push this branch's commits to another ref — identical SHAs make GitHub auto-merge this session's PR. Instead squash onto a fresh side branch, named after this one so Eva links the new PR to this chat: \`git fetch origin && git checkout --no-track -b ${branchName}-<short-slug> origin/${baseBranch} && git merge --squash ${branchName} && git commit -m "<summary>" && git push -u origin refs/heads/${branchName}-<short-slug>:refs/heads/${branchName}-<short-slug> && gh pr create --fill --base ${baseBranch} && git checkout ${branchName}\`. Always push by explicit refspec like that — never \`git push origin HEAD\` or a bare \`git push\`. Resolve squash conflicts if any. After that PR merges, merge the base branch into ${branchName} before continuing.
- Questions only: answer without unnecessary edits. No build/lint/test unless asked.${runtime?.askTeammatesEnabled === true ? ASK_TEAMMATES_INSTRUCTION : ""}
- Never commit images/video or \`plan.md\`. Minimal changes.${buildAgentMemoryBlock(runtime?.agentMemoryEnabled)}${staticInSystemPrompt ? "" : CHAT_STATIC_INSTRUCTIONS}${ownedInstructions(buildReadableReposBlock(readableRepos))}`;
}
