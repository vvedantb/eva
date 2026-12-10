import { CHAT_LOG_AGENT_TITLE_MAX } from "@eva/shared/chatLog";
import { PERSONALISATION_PRESETS, type RoleUser } from "../validators";
import { primaryLinkPath } from "../_sandbox_runtime/workspaceLayout";

/** Builds the custom instructions block from a user's role preset and custom instructions. */
export function buildCustomInstructionsBlock(
  role: RoleUser | undefined,
  customInstructions: string | undefined,
): string {
  const parts: string[] = [];

  if (role && role in PERSONALISATION_PRESETS) {
    parts.push(PERSONALISATION_PRESETS[role].prompt);
  }
  if (customInstructions) {
    parts.push(customInstructions);
  }

  if (parts.length === 0) return "";
  return `\n\n## Custom Instructions\n${parts.join("\n\n")}`;
}

/** Builds the per-app system prompt block, appended to every quick task and session run for that app. */
export function buildSystemPromptBlock(
  systemPrompt: string | undefined,
): string {
  if (!systemPrompt || !systemPrompt.trim()) return "";
  return `\n\n## System Prompt\n${systemPrompt}`;
}

/** Repo-relative folder holding agent memory when the repo opts in. */
export const AGENT_MEMORY_DIR = ".eva/memory";

/**
 * How a memory entry is written, after the Agent Memory Repo spec
 * (github.com/AgentMemoryRepo/agentmemoryrepo). Shared by the per-turn block
 * and the dreaming automation so both enforce the same format and rules.
 */
export const AGENT_MEMORY_FORMAT = `- \`${AGENT_MEMORY_DIR}/MEMORY.md\` is the short entry point: one-line bullets plus \`[[path]]\` links to topic files in the same folder (e.g. \`[[billing/pricing.md]]\`). Keep it under ~100 lines.
- One fact per bullet, stated once and linked from elsewhere, with metadata: \`- Fact. [source: <PR, file or chat>, added: YYYY-MM-DD]\`.
- Worth saving: non-obvious lessons, gotchas, decisions and the reason for them, user preferences, useful queries or commands. Not worth saving: anything the code, git history or CLAUDE.md already records.
- Never save secrets, tokens, credentials, customer or client data, or anything that identifies a person. Describe the pattern instead.`;

/** Per-turn memory instructions; empty unless the repo opted in. */
export function buildAgentMemoryBlock(enabled: boolean | undefined): string {
  if (enabled !== true) return "";
  return `\n\n## Agent memory (this repo opted in):
Notes from earlier sessions live in \`${AGENT_MEMORY_DIR}/\` at the repo root. Read \`MEMORY.md\` before starting work and grep the folder or follow links for anything relevant. When you learn something a later session would need, or find an entry is wrong, update the folder in the same turn and commit it with your other changes.
${AGENT_MEMORY_FORMAT}`;
}

/** Lists sibling repositories the sandbox's git credentials can clone and push; empty when there are none. */
export function buildReadableReposBlock(
  repos: ReadonlyArray<{ owner: string; name: string }>,
): string {
  const [first] = repos;
  if (first === undefined) return "";
  const list = repos.map((repo) => `${repo.owner}/${repo.name}`).join(", ");
  return `\n\n## Other repositories you may use
Your git credentials can also clone, fetch and push these repositories: ${list}.
Clone one under /tmp when a task needs its code, e.g. \`git clone https://github.com/${first.owner}/${first.name}.git /tmp/${first.name}\`.
Push only when the user asks, to a feature branch or an existing PR branch, never to the default branch unless told to. Never force-push a branch you did not create. \`gh\` cannot see these repositories, so you cannot open PRs there; give the user the branch's compare link instead.`;
}

/**
 * Monorepo scope: which app this session/task is for. A default, not a write
 * fence — shared packages and backend stay in scope when the change belongs
 * there. Sibling apps under `apps/` stay out unless the user asks.
 */
export function buildRootDirectoryInstruction(rootDirectory: string): string {
  if (!rootDirectory) return "";
  return `\nMonorepo: this session is for "${rootDirectory}". Start there. Change shared packages and backend when the task needs them. Leave other apps alone unless asked.`;
}

/** Reply-length constraint appended to every session turn prompt. */
export const RESPONSE_LENGTH_INSTRUCTION =
  "\n\nResponse length: Hyper-concise — 1–3 short bullet lines max. Outcomes only; no process, paths, jargon, or code.";

/**
 * Writing style for every chat reply: ASD-STE100 Simplified Technical English,
 * applied loosely. Full STE bans non-dictionary words, which would strip the
 * domain terms (workflow, lease, commit) a dev reader needs, so those stay.
 */
export const COMMUNICATION_STYLE_INSTRUCTION =
  "\n\nWriting style: follow ASD-STE100 Simplified Technical English about 80% of the way. One idea per sentence, about 20 words or fewer. Active voice, simple present or past tense. One word for one meaning; literal verbs, no idioms. Numbered steps for sequences, bullets for conditions. Keep technical names and domain terms, and keep the reason behind each decision.";

/**
 * Ask before inventing a visual, and name every visual you changed.
 *
 * A trophy icon and a `green.1` alert wash nobody requested rode along inside a
 * large tabs feature, were never mentioned, and shipped to production
 * unreviewed — a diff that size hides a one-line icon swap.
 *
 * Deliberately narrow. "Ask whenever unsure" produces a turn that stalls on
 * every judgement call, and a user who learns to wave questions through; the
 * trigger here is only a *visible* choice the ask did not make, where an
 * existing pattern cannot settle it. Both tools are named because blocking
 * `AskUserQuestion` only exists on session runs
 * (`callback-src/config.ts` `BLOCKING_QUESTIONS_ENABLED`) and only on the Claude
 * SDK provider, while `render_ui` is on every sandbox token — the trophy came
 * from a quick task on a Cursor model, where the first tool does not block.
 *
 * The ambiguous-target line came from a quick task where the agent guessed
 * twice: "the preview" (moved the step title, not the card) and "the gap
 * already includes the error" (added 24px instead of using the empty space).
 *
 * The report half explicitly overrides RESPONSE_LENGTH_INSTRUCTION so the
 * concise-reply rule cannot swallow those lines.
 */
export const VISUAL_CHANGE_INSTRUCTION = `

## Visual decisions: ask first, then report
When the work needs a visible choice the user did not make — which icon, which colour, which wording, where a new control goes — do not invent one silently.
1. **Reuse first.** If the codebase already solves the same thing, copy that pattern and say you did. This settles most cases without a question.
2. **Otherwise ask, before you build it.** \`AskUserQuestion\` when you have it (it blocks and waits for a real answer); otherwise the eva MCP tool \`render_ui\` with two or three \`reply\` buttons naming the concrete options. Ask once, with options, not an open-ended "what would you like?".
3. **Never stall.** If nobody can answer (an autonomous run), pick the closest existing pattern, build it, and report it as a choice. A blocked turn helps nobody.
If a request can point at two different elements or results (the "Preview" title or the preview card; add new space or use the empty space), ask which one before you build. Do not guess.
This is for visible choices only. Implementation details — naming, file layout, how you structure the code — are yours to make; asking about those wastes the user's attention and trains them to wave questions through.

## Visual changes (always report)
Name every visible change you made, however small, and separately flag the ones you chose rather than were asked for — icon, colour, spacing, radius, shadow, copy, empty/loading state, hover/focus/disabled state, motion, layout. A one-line icon swap inside a large feature diff is exactly what slips through review and reaches production unseen.
- Write invented choices as "chose X (not asked for)" with what you picked and why.
- This overrides the reply-length limit: these lines are always in scope.`;

/**
 * Nudge towards `render_ui`, `render_html` and `submit_feedback`. Appended to the shared
 * chat-turn prompt, so sessions, quick tasks and project chat all get it — both
 * tools are on every sandbox token, and without a prompt line agents never
 * reach for them.
 */
export const CHAT_UI_INSTRUCTION = `

Interactive panels (optional): when a result is mostly numbers, a checklist, a comparison table, or a closed question, call the eva MCP tool \`render_ui\` instead of writing it out. You supply the content blocks, Eva lays them out, and a button with \`reply\` lets the user answer in one tap. One panel per reply at most, and keep your own reply as short as ever.

Visual pages (optional): when a chart, diagram, mockup or small interactive page explains a result better than text or blocks, call the eva MCP tool \`render_html\` with one self-contained HTML page. Screenshot it with agent-browser before you call the tool.

Feedback: when the user clearly shows frustration with Eva or clearly says something went well, or asks you to send feedback, call the eva MCP tool \`submit_feedback\` once for that issue. Then tell the user in one short line that you sent it.`;

/**
 * Tells chat agents that Manager Ave (`_ave/prompt.ts`) exists: its messages
 * arrive like the user's (`sentViaOrchestrator` is not shown to the agent), and
 * agents should point users at it for multi-agent work rather than at nothing.
 */
export const MANAGER_AVE_INSTRUCTION = `

## Manager Ave
Manager Ave is the user's orchestrator in Eva. It starts sessions and quick tasks in any repo the user can reach, watches them, passes results between them and reports back. The user opens it with the Manager Ave button in Eva.
- A message in this chat can come from Manager Ave instead of the user. Treat it the same way. Ave reads your reply and relays it.
- When the user wants work in several repos at once, or wants to keep track of several agents, tell them that Manager Ave can run it.`;

export const PROPOSE_SESSION_FOLLOW_UP_RULE =
  "For one follow-up of your own, use `propose_session`.";

/**
 * Chat markdown shows a hover card for a GitHub PR or issue link and for an Eva
 * link to a session, quick task, project or doc (`ChatMarkdownLink` in
 * apps/web, parsed by `parseGithubItemLink` / `parseEvaEntityLink`). A bare
 * "#12" gets no card, so every agent, Manager Ave included, is told to write
 * real links.
 */
export const CHAT_LINKS_INSTRUCTION = `

## Links in replies
Eva chat shows a hover card for some links, so link to things instead of only naming them. Use the title as the link text, not the raw address.
- Pull request or issue: a markdown link to its full GitHub address, e.g. [acme/web#12](https://github.com/acme/web/pull/12). Never a bare "#12" or "PR 12".
- Session, quick task, project or doc: a markdown link to its Eva path, e.g. [Fix login redirect](/acme/web/sessions/42). Eva tool results give it as "path". The form is /owner/repo/<section>/<numId>, where <section> is sessions, quick-tasks, projects or docs; a monorepo app adds its folder after the repo.`;

/**
 * Keeps the chat's Log (Documents tab) current, so someone returning weeks
 * later can catch up without reading the chat. Answered questions and commits
 * are logged by Eva itself.
 */
export const CHAT_LOG_INSTRUCTION = `

## Chat log (Documents tab):
This chat keeps a Log so the user can catch up later without reading the chat. The user skims it: write headlines, not paragraphs. Before you finish a turn, call eva MCP \`log_entry\` once for each of these that happened in the turn:
- kind "decision": an approach, scope or design choice that you or the user settled. Put the reason in "body".
- kind "research": a finding that shaped the work, and what you concluded.
- kind "change": what you built or changed, in user terms. One entry for each change, not one for each file.
Rules:
- Title: a headline of ${CHAT_LOG_AGENT_TITLE_MAX} characters or fewer. Keep the key fact or number. No markdown.
- Body: optional, at most 3 short bullets (the reason, the key evidence, an open risk). No narration of steps.
- When a decision, finding or figure changes, log the new entry and pass the old entry's id as "supersedes" (call \`read_chat_log\` to find it). Do not leave two versions side by side.
- Never log housekeeping: branch syncs, merges or rebases with main, sandbox or dev-server state, test runs.
- Skip routine turns (a plain question answered, no decision taken). Never repeat an entry that is already logged.
Eva logs answered questions, and adds each turn's commit range to your change entry. If you are unsure what was agreed earlier in this chat, call \`read_chat_log\`.
Good: title "Transit billed at Essentials: Sussex + Frimley max $112/month", body "- No traffic-aware routing, so not Pro.\\n- 10,000 free elements a month.\\n- Confirm on the first bill."
Bad: title "I checked the pricing again and found that I was wrong last time", body of four paragraphs.`;

/** Asks the agent to check every requirement against the real result before it ends a coding turn. */
export const VERIFY_BEFORE_FINISH_INSTRUCTION = `

## Finishing coding work
Before you end a turn that changed code, files or system state:
1. Re-read the request. List every concrete requirement: paths, names, formats, ports, outputs, edge cases.
2. Check each one against the real result. Run the tests, the program or a command that shows the output. Reading your own code is not a check.
3. If no test covers a requirement, write a quick check and run it. Remove it afterwards if it should not stay.
4. If a check fails, fix the cause and check again. Report done only when every check passes; otherwise say what still fails.
5. Run builds, servers and slow jobs in the background with a timeout and poll their output. Never block on a command that may not finish.
Skip a check only when the repo's own instructions forbid running it, and say so.`;

/** One linked repo, as the prompt needs to describe it to the agent. */
export type LinkedRepoPromptRow = {
  owner: string;
  name: string;
  path: string;
  branchName: string;
  baseBranch: string;
};

/**
 * Builds the "Linked repositories" prompt block for a multi-repo session.
 * Empty string for an ordinary single-repo session (no `linkedRepos`) — every
 * other prompt section stays byte-identical to before multi-repo sessions
 * existed.
 */
export function buildLinkedReposSection(
  primary: { owner: string; name: string; branchName: string },
  linkedRepos: LinkedRepoPromptRow[],
  commitMessage: string,
): string {
  if (linkedRepos.length === 0) return "";
  const primaryLine = `- ${primary.owner}/${primary.name}   ${primaryLinkPath(primary.name)}   (primary, your cwd)   branch ${primary.branchName}`;
  const linkedLines = linkedRepos.map(
    (repo) =>
      `- ${repo.owner}/${repo.name}   ${repo.path}   branch ${repo.branchName}   base ${repo.baseBranch}`,
  );
  return `

## Linked repositories
This session spans several repos. All are checked out under /tmp/workspace:
${[primaryLine, ...linkedLines].join("\n")}
Commit in each repo you change: cd <path> && git add -A -- ':!*.png' ':!*.jpg' ':!recordings/' ':!plan.md' && git diff --cached --quiet || git commit -m "task: ${commitMessage}".
Before running a linked repo's commands, load its env: cd <path> && set -a && . ./.env.eva && set +a (the file is absent when the repo has no Eva env vars).
Never push. Eva pushes every repo that has new commits and opens one PR per repo after the turn.
Keep plan.md, screenshots/ and recordings/ in /tmp/repo.`;
}
