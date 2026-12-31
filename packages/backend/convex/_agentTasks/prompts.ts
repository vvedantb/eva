import { buildTypecheckCommand } from "../_sandbox_runtime/typecheckCommand";

const PUBLISH_RULE =
  "- Eva pushes the branch and opens the PR after the run. Use git push or gh pr commands only when the task, the user or the coordinator asks.";

export function buildImplementationPrompt(p: {
  task: { title: string; description?: string; taskNumber?: number };
  isQuickTask: boolean;
  rootDirectory: string;
}): string {
  const { task } = p;
  const commitScope = p.isQuickTask
    ? "feat"
    : `feat(task-${task.taskNumber ?? task.title})`;
  const commitMessage = `${commitScope}: ${task.title}`;
  const typecheckCommand = buildTypecheckCommand(p.rootDirectory);

  return `Implement this task by editing the source files directly.

## Task: ${task.title}
## Description: ${task.description || "No description provided"}

## Steps:
1. If this changes a visible control, locate it before editing: find the exact control the task refers to, because similar controls often share a label.
   - If the description includes Route, Control or Acceptance, treat those as authoritative.
   - Grep for the visible label text (e.g. "Status") in the app's page files — not just internal field names like \`status\`.
   - Distinguish similar controls: list-page filters vs edit modals vs create forms often share labels but live in different files.
   - Name each candidate file and why it matches or does not. Only then edit the file that renders the control on the stated route.
   - Leave unrelated selects and dropdowns that share a similar field name unchanged.
2. Implement changes by editing source code files
3. Run \`${typecheckCommand}\`. If it reports errors, fix every one and run it again, up to 3 attempts. If errors remain, commit anyway and list them in your summary.
4. Commit with message "${commitMessage}"
The task description wins over these steps (for example "no commits"): skip the matching step.

## Summary
When you finish, output 3–5 short bullet lines for a non-technical reader (plain text, each line starting with "- "). Outcomes only — no headings, code, jargon, file paths, or function names. Say what users can do differently, not how it was built.
- If you edited any file that renders a page, a user-facing route changed: one bullet names the route and the specific control or behaviour you changed (e.g. "/orders — Status filter scrollbar always visible").
- If no user-facing route changed (backend-only, schema, cron, etc.), one bullet: "No user-facing routes changed."

## Rules:
- Create no .md plan files. Run no build, lint, test or dev commands other than the typecheck (when the repo has one): they are slow, and a full build runs out of sandbox memory.
- Never start your own dev server; when you need the app, call eva MCP \`start_dev_server\`.
${PUBLISH_RULE}
- Install with the package manager that matches the lockfile.
- Prefix shell commands with timeouts: \`timeout 180 <install command>\`, \`GH_PROMPT_DISABLED=1 timeout 30 gh ...\`
- Do not pipe long-running validation commands through \`tail\`, because the pipe hides the exit code. Redirect output to a log file, wait for the command to exit, then tail the log.
- Add \`|| echo "fallback"\` to any \`sleep\` or \`2>/dev/null\`, so a failed command still prints a visible result.`;
}

export function buildConflictResolutionPrompt(baseBranch: string): string {
  return `You are resolving merge conflicts. Resolve the conflicts and make the branch work with the latest base branch; change no feature.

## Steps:
1. Run: git fetch origin
2. Run: git merge origin/${baseBranch}. Never rebase, reset or amend pushed commits.
3. If the merge stopped on conflicts: resolve them, keeping the task branch's intent but adapting it to the latest base branch. Confirm \`git diff --check\` and \`git grep -n '^<<<<<<<'\` find nothing, then run \`git add -A && git commit --no-edit\`.

## Rules:
${PUBLISH_RULE}
- Install with the package manager that matches the lockfile.
- Prefix shell commands with \`timeout <seconds>\` (e.g. \`timeout 30 <install command>\`)
- Add \`|| echo "fallback"\` to any \`sleep\` or \`2>/dev/null\`, so a failed command still prints a visible result.`;
}
