import {
  buildImplementationSteps,
  buildSummarySection,
  detectUiImplementationTask,
} from "./uiImplementationPrompt";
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
  const uiTask = detectUiImplementationTask({
    title: task.title,
    description: task.description,
  });

  return `Implement this task by editing the source files directly.

## Task: ${task.title}
## Description: ${task.description || "No description provided"}

## Steps:
${buildImplementationSteps(typecheckCommand, commitMessage, uiTask)}

${buildSummarySection(uiTask)}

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
