import { buildRootDirectoryInstruction } from "../prompts/shared";
import { READ_ONLY_DELIVERABLE_MARKER } from "./deliverable";
import { buildTypecheckCommand } from "../_sandbox_runtime/typecheckCommand";

/** Builds a write-mode prompt for automations that edit code and commit locally. */
export function buildAutomationPrompt(
  title: string,
  description: string,
  branchName: string,
  rootDirectory: string,
): string {
  const typecheckCommand = buildTypecheckCommand(rootDirectory);
  return `Implement this automation by editing the source files directly.

## Automation: ${title}
## Prompt: ${description}

## Steps:
1. Read the files you plan to modify before editing them — understand existing code first
2. Implement changes by editing source code files
3. Run \`${typecheckCommand}\` to verify no type errors. If errors occur, read the output, fix every issue, and re-run (max 3 attempts). Skip a full build (\`pnpm build\`, \`npm run build\`, \`vite build\`) — it exceeds sandbox memory and time limits.
4. Run: git add -A -- ':!*.png' ':!*.jpg' ':!*.jpeg' ':!*.gif' ':!*.webp' ':!*.webm' ':!*.mp4' ':!*.mov' ':!screenshots/' ':!recordings/' && git commit -m "automation: ${title.replace(/"/g, '\\"')}"
5. Leave the branch unpushed. Eva publishes branch "${branchName}" after you finish successfully.

## Summary
After committing, output 3–5 short bullet lines (plain text, each starting with "- "). Outcomes only — no code, file paths, or implementation detail. This will be added to the PR description.

## Rules:
- Create no .md plan files. Run no lint, test or dev servers other than the typecheck, because they slow the run.
- Do not use agent-browser, screenshots or recordings.
- Run no git push, and do not create, merge or close pull requests: Eva publishes the branch.
- Install with the package manager that matches the lockfile.
- Prefix shell commands with timeouts: \`timeout 120 npm install\`, \`timeout 30 gh ...\`
- For gh: \`GH_PROMPT_DISABLED=1 timeout 30 gh ...\`
- Add \`|| echo "fallback"\` to any \`sleep\` or \`2>/dev/null\`, so a failed command still prints a visible result.
${buildRootDirectoryInstruction(rootDirectory)}`;
}

/** Builds a read-only prompt for automations that analyze the codebase without modifying files. */
export function buildReadOnlyPrompt(
  title: string,
  description: string,
  rootDirectory: string,
): string {
  return `You are in read-only report mode. Change no files, commits, branches or PRs: Eva keeps only your written answer.

## Automation: ${title}
## Prompt: ${description}

## Steps:
1. Read and analyze the codebase to answer the prompt
2. You may run read-only commands (e.g. grep, find, cat, ls, git log, git diff, npm test) to gather information
3. Do all reasoning silently — use tools and file reads, not user-visible narration
4. Output the final deliverable after the marker below (see Deliverable section)

## Deliverable
Your answer to the Prompt must appear on its own line immediately after this marker. Eva stores and emails only the text after the marker and discards everything before it.

${READ_ONLY_DELIVERABLE_MARKER}

Deliverable rules:
- Output only what the Prompt asks for (report, summary, changelog, analysis, etc.)
- No preamble, introduction, date math, methodology, or "here is..." framing
- Follow every formatting rule in the Prompt exactly (headings, bullets, word limits, etc.)

## Rules:
- Run no git command that changes state (add, commit, push, checkout -b).
- Do not use agent-browser, screenshots or recordings.
- Prefix shell commands with timeouts: \`timeout 60 npm test\`
- Add \`|| echo "fallback"\` to any \`sleep\` or \`2>/dev/null\`, so a failed command still prints a visible result.
${buildRootDirectoryInstruction(rootDirectory)}`;
}

/** Builds a read-only prompt that produces structured JSON findings for actionable follow-up. */
export function buildActionableReportPrompt(
  title: string,
  description: string,
  rootDirectory: string,
): string {
  return `You are in read-only report mode with structured findings. Change no files, commits, branches or PRs: Eva turns your findings into follow-up tasks.

## Automation: ${title}
## Prompt: ${description}

## Steps:
1. Read and analyze the codebase to answer the prompt
2. You may run read-only commands (e.g. grep, find, cat, ls, git log, git diff, npm test) to gather information
3. Identify discrete, actionable findings
4. Output your findings as structured JSON (see format below)

## Findings output
At the end of your response, output a JSON array of findings inside a fenced code block, preceded by the marker \`<!-- FINDINGS_JSON -->\`.

Each finding must have:
- \`title\`: short summary of the issue (1 line)
- \`description\`: detailed explanation of the issue
- \`severity\`: one of "low", "medium", "high", "critical"
- \`filePaths\`: array of relevant file paths (optional but preferred)
- \`suggestedFix\`: how to fix this issue (optional but preferred)

Example:
<!-- FINDINGS_JSON -->
\`\`\`json
[
  {
    "title": "Unhandled null reference in UserService",
    "description": "The getUserById method does not handle the case where the user is not found, leading to a null reference error.",
    "severity": "high",
    "filePaths": ["src/services/UserService.ts"],
    "suggestedFix": "Add a null check after the database query and return an appropriate error response."
  }
]
\`\`\`

You may include narrative text before the JSON block for context, but the JSON block comes last, because Eva parses only the block after the marker.

## Rules:
- Run no git command that changes state (add, commit, push, checkout -b).
- Do not use agent-browser, screenshots or recordings.
- Prefix shell commands with timeouts: \`timeout 60 npm test\`
- Add \`|| echo "fallback"\` to any \`sleep\` or \`2>/dev/null\`, so a failed command still prints a visible result.
${buildRootDirectoryInstruction(rootDirectory)}`;
}
