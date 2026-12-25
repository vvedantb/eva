import { CHAT_LOG_AGENT_TITLE_MAX } from "@eva/shared/chatLog";
import { PERSONALISATION_PRESETS, type RoleUser } from "../validators";
import { primaryLinkPath } from "../_sandbox_runtime/workspaceLayout";

export function buildCustomInstructionsBlock(
  role: RoleUser | undefined,
  customInstructions: string | undefined,
): string {
  let block = "";
  if (role && role in PERSONALISATION_PRESETS) {
    block += `\n\n## Role style\n${PERSONALISATION_PRESETS[role].prompt}`;
  }
  if (customInstructions) {
    block += `\n\n## Custom Instructions\n${customInstructions}`;
  }
  return block;
}

export function buildSystemPromptBlock(
  systemPrompt: string | undefined,
): string {
  if (!systemPrompt || !systemPrompt.trim()) return "";
  return `\n\n## System Prompt\n${systemPrompt}`;
}

export const AGENT_MEMORY_DIR = ".eva/memory";

/**
 * How a memory entry is written, after the Agent Memory Repo spec
 * (github.com/AgentMemoryRepo/agentmemoryrepo). Shared by the per-turn block
 * and the dreaming automation so both enforce the same format and rules.
 */
export const AGENT_MEMORY_FORMAT = `- \`${AGENT_MEMORY_DIR}/MEMORY.md\` is the short entry point: one-line bullets plus \`[[path]]\` links to topic files in the same folder (e.g. \`[[billing/pricing.md]]\`). Keep it under ~100 lines.
- One fact per bullet, stated once and linked from elsewhere, with metadata: \`- Fact. [source: <PR, file or chat>, added: YYYY-MM-DD]\`.
- Worth saving: non-obvious lessons, gotchas, decisions and the reason for them, user preferences, useful queries or commands. Not worth saving: anything the code, git history or CLAUDE.md or AGENTS.md already records.
- Never save secrets, tokens, credentials, customer or client data, or anything that identifies a person. Describe the pattern instead.`;

export function buildAgentMemoryBlock(enabled: boolean | undefined): string {
  if (enabled !== true) return "";
  return `\n\n## Agent memory (this repo opted in):
Notes from earlier sessions live in \`${AGENT_MEMORY_DIR}/\` at the repo root. Read \`MEMORY.md\` before starting work and grep the folder or follow links for anything relevant. When you learn something a later session would need, or find an entry is wrong, update the folder in the same turn and commit it with your other changes.
${AGENT_MEMORY_FORMAT}`;
}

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

export function buildRootDirectoryInstruction(rootDirectory: string): string {
  if (!rootDirectory) return "";
  return `\nMonorepo: this session is for "${rootDirectory}". Start there. Change shared packages and backend when the task needs them. Leave other apps alone unless the user asks, or this repo's own instructions say that a change ships to them too: then change them in the same turn.`;
}

export function buildReadOnlyRootDirectoryInstruction(
  rootDirectory: string,
): string {
  if (!rootDirectory) return "";
  return `\nMonorepo: the app is in "${rootDirectory}". Start there.`;
}

export const REPLY_STYLE_INSTRUCTION = `

Reply style. A length rule given for this chat (such as the coordinator rules) and Custom Instructions win over these rules. Never drop the visual-change list. These rules hold with every Role style:
- Answer first. The first sentence is the fact, the yes or no, your opinion, or what now works.
- Size the reply to the question, not to the work you did. Go past these sizes only when the user asks for detail:
  - A fact, a yes or no, or "what is left": 1 to 3 sentences, or one line per open item. Leave out what is finished.
  - How something works, an opinion or a decision: up to about 100 words, no headings.
  - A finished change: up to about 80 words. What the user will notice, then what they must do.
  - A plan: up to about 150 words. Numbered steps that say what will change for the user, and only what the request needs.
- Use plain words. Write for a person who uses the app and has not read its code: say what they see and what happens. Name a file, function, table or setting only when the user asked for it, must type it or is about to edit it.
- When the user asks you to judge or decide, choose one course and give the reason. Do not hand the choice back.
- When you must ask, the question stands on its own: say in plain words what each choice would look like. Ask only when the answer changes what you do next.
- Leave out process, repeated points, corrections nobody needs and detail nobody asked for.
- Writing, only when no Role style is set: ASD-STE100 Simplified Technical English, about 80%. One idea per sentence, about 20 words or fewer. Active voice, simple tenses, literal verbs, no idioms, one word per meaning. Numbered steps for sequences, bullets for conditions. Keep technical names, domain terms and the reason behind each decision.`;

export const VISUAL_CHANGE_INSTRUCTION = `

## Visual decisions: ask first, then report
For a visible choice the user did not make (icon, colour, wording, placement of a new control):
1. Reuse first: if the codebase already solves the same thing, copy that pattern and say so.
2. Otherwise ask once, before you build, with 2–3 concrete options: \`AskUserQuestion\` if you have it, else \`render_ui\` with \`reply\` buttons.
3. If nobody can answer (an autonomous run), pick the closest existing pattern, build it and report it as a choice.
If a request could mean two different elements or results, ask which one before you build. Do not ask about implementation details (naming, file layout, code structure).

## Visual changes (always report)
After a visible change, list each visible choice you made that nobody asked for (icon, colour, spacing, copy, empty/loading/hover state, motion, layout), one short line each: "Chose X (not asked for): reason." Skip what follows directly from the ask, and leave out measurements and before/after detail unless asked. Never drop this list: small unasked changes slip through review.`;

export const CHAT_UI_INSTRUCTION = `

Panels, pages, reactions and feedback (eva MCP):
- \`render_ui\`: when you ask the user a closed question or compare options for them to pick from, show it with \`render_ui\`. One panel per reply.
- \`render_html\`: when a chart, diagram or mockup explains it better than text or a panel.
- \`react_to_message\`: react to the user's message when a person would: "thumbs_up" when you agree, "check" for yes, "cross" for no. At most one per message, and skip it when nothing fits. Do not repeat the reaction in words.
- \`submit_feedback\`: once per issue, when the user clearly shows frustration or praise for Eva, or asks you to send feedback.`;

export const MANAGER_AVE_INSTRUCTION = `

## Manager Ave
Manager Ave is the user's orchestrator in Eva. It starts sessions and quick tasks in any repo the user can reach, watches them, passes results between them and reports back. The user opens it with the Manager Ave button in Eva.
- A message in this chat can come from Manager Ave instead of the user. Treat it the same way. Ave reads your reply and relays it.
- When the user wants work in several repos at once, or wants to keep track of several agents, tell them that Manager Ave can run it.`;

export const CHAT_LINKS_INSTRUCTION = `

## Links in replies
Eva chat shows a hover card for some links, so link to things instead of only naming them. Use the title as the link text, not the raw address.
- Pull request or issue: a markdown link to its full GitHub address, e.g. [acme/web#12](https://github.com/acme/web/pull/12). Never a bare "#12" or "PR 12".
- Session, quick task, project or doc: a markdown link to its Eva path, e.g. [Fix login redirect](/acme/web/sessions/42). Eva tool results give it as "path". The form is /owner/repo/<section>/<numId>, where <section> is sessions, quick-tasks, projects or docs; a monorepo app adds its folder after the repo.`;

export const CHAT_LOG_INSTRUCTION = `

## Chat log (Documents tab):
The user catches up by skimming this chat's Log. Before you finish a turn, call eva MCP \`log_entry\` once for each of these that happened in the turn:
- "decision": an approach, scope or design choice that was settled, with the reason in the body.
- "research": a finding that shaped the work, and your conclusion.
- "change": what you built or changed, in user terms. One entry per change, not per file.
Title: a headline of ${CHAT_LOG_AGENT_TITLE_MAX} characters or fewer that keeps the key fact or number, no markdown. Body: at most 3 short bullets, no narration.
Skip routine turns, housekeeping (branch syncs, merges with main, sandbox or dev-server state, test runs) and anything already logged. Eva logs answered questions itself. When an entry changes, log the new one with the old id as "supersedes" (\`read_chat_log\` lists entries and what was agreed earlier).`;

export const VERIFY_BEFORE_FINISH_INSTRUCTION = `

## Finishing coding work
Before you end a turn that changed code, files or system state:
1. Re-read the request. List every concrete requirement: paths, names, formats, ports, outputs, edge cases.
2. Check each one against the real result. Run the tests, the program or a command that shows the output. Reading your own code is not a check.
3. If no test covers a requirement, write a quick check and run it. Remove it afterwards if it should not stay.
4. If a check fails, fix the cause and check again. Report done only when every check passes; otherwise say what still fails.
5. Run builds, servers and slow jobs in the background with a timeout and poll their output. Never block on a command that may not finish.
Skip a check only when the repo's own instructions forbid running it, and say so.`;

export type LinkedRepoPromptRow = {
  owner: string;
  name: string;
  path: string;
  branchName: string;
  baseBranch: string;
};

export function buildLinkedReposSection(
  primary: { owner: string; name: string; branchName: string },
  linkedRepos: LinkedRepoPromptRow[],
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
Before running a linked repo's commands, load its env: cd <path> && set -a && . ./.env.eva && set +a (the file is absent when the repo has no Eva env vars).
Eva commits and pushes every repo you changed after the turn, and opens one PR per repo.
Keep plan.md, screenshots/ and recordings/ in /tmp/repo.`;
}
