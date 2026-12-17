import {
  buildImplementationSteps,
  buildSummarySection,
  detectUiImplementationTask,
} from "./uiImplementationPrompt";
import {
  buildAgentMemoryBlock,
  buildReadableReposBlock,
  buildRootDirectoryInstruction,
  buildSystemPromptBlock,
} from "../prompts";
import { buildTypecheckCommand } from "../_sandbox_runtime/typecheckCommand";
import { PRIMARY_REPO_DIR } from "../_sandbox_runtime/workspaceLayout";

/** Builds the full implementation prompt sent to the AI agent in the sandbox. */
export function buildImplementationPrompt(
  task: { title: string; description?: string; taskNumber?: number },
  branchName: string,
  isQuickTask: boolean,
  rootDirectory: string,
  _repoOwner: string,
  _repoName: string,
  projectContext?: { title: string; description?: string },
  systemPrompt?: string,
  readableRepos: ReadonlyArray<{ owner: string; name: string }> = [],
  agentMemoryEnabled = false,
): string {
  const commitScope = isQuickTask
    ? "feat"
    : `feat(task-${task.taskNumber ?? task.title})`;
  const commitMessage = `${commitScope}: ${task.title}`;
  const typecheckCommand = buildTypecheckCommand(rootDirectory);
  const uiTask = detectUiImplementationTask({
    title: task.title,
    description: task.description,
  });

  const projectSection = projectContext
    ? `## Project: ${projectContext.title}${projectContext.description ? `\n${projectContext.description}` : ""}

`
    : "";

  return `Implement this task by editing the source files directly.

${projectSection}## Task: ${task.title}
## Description: ${task.description || "No description provided"}

## Steps:
${buildImplementationSteps(typecheckCommand, commitMessage, branchName, uiTask)}

${buildSummarySection(uiTask)}

## Rules:
- Create no .md plan files. Run no lint, test or dev commands other than the typecheck (when the repo has one), because they are slow and the dev server is not yours to start.
- Run no git push or gh pr commands: Eva publishes the branch and opens the PR after a successful run.
- Install with the package manager that matches the lockfile.
- Prefix shell commands with timeouts: \`timeout 180 <install command>\`, \`timeout 30 gh ...\`
- For gh: \`GH_PROMPT_DISABLED=1 timeout 30 gh ...\`
- Do not pipe long-running validation commands through \`tail\`, because the pipe hides the exit code. Redirect output to a log file, wait for the command to exit, then tail the log.
- Add \`|| echo "fallback"\` to any \`sleep\` or \`2>/dev/null\`, so a failed command still prints a visible result.
- If this task asks for screenshots or a recording, write them to \`${PRIMARY_REPO_DIR}/screenshots/\` (stills) or \`${PRIMARY_REPO_DIR}/recordings/\` (video) using absolute paths, and leave them there when you finish — Eva uploads whatever is in those two folders and posts it into the task chat. Never paste a URL instead, and never commit them.${buildRootDirectoryInstruction(rootDirectory)}${buildSystemPromptBlock(systemPrompt)}${buildReadableReposBlock(readableRepos)}${buildAgentMemoryBlock(agentMemoryEnabled)}`;
}

/** Builds a prompt for resolving merge conflicts against the base branch. */
export function buildConflictResolutionPrompt(
  branchName: string,
  baseBranch: string,
  rootDirectory: string,
  _repoOwner: string,
  _repoName: string,
  systemPrompt?: string,
): string {
  return `You are resolving merge conflicts. Resolve the conflicts and make the branch work with the latest base branch; change no feature.

## Steps:
1. Run: git fetch origin
2. Run: git merge origin/${baseBranch}
3. If there are merge conflicts, resolve them — keep the task branch's implementation intent intact but adapt it to work with the latest base branch changes
4. Run: git add -A -- ':!*.png' ':!*.jpg' ':!*.jpeg' ':!*.gif' ':!*.webp' ':!*.webm' ':!*.mp4' ':!*.mov' ':!screenshots/' ':!recordings/' && git commit -m "fix: resolve merge conflicts with ${baseBranch}"
5. Leave the branch unpushed. Eva publishes branch "${branchName}" after you finish successfully.

## Rules:
- Run no git push or gh pr commands: Eva publishes the branch and opens the PR after a successful run.
- Install with the package manager that matches the lockfile.
- Prefix shell commands with \`timeout <seconds>\` (e.g. \`timeout 30 <install command>\`)
- Add \`|| echo "fallback"\` to any \`sleep\` or \`2>/dev/null\`, so a failed command still prints a visible result.${buildRootDirectoryInstruction(rootDirectory)}${buildSystemPromptBlock(systemPrompt)}`;
}
