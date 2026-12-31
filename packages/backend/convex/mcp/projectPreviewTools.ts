import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import { sandboxOwnerKey } from "@eva/shared";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import type { ProjectPreviewView } from "../_projects/preview";
import { guarded, type McpCredentials } from "./toolShared";
import { defineTool, type EvaTool } from "./registry";
import { projectCallerOf } from "./projectScope";

const DEFAULT_LOG_LINES = 100;
const MAX_LOG_LINES = 1000;
const DEFAULT_COMMAND_TIMEOUT_SECONDS = 300;
const MAX_COMMAND_TIMEOUT_SECONDS = 600;

type RunningPreview = {
  view: ProjectPreviewView;
  sessionId: Id<"sessions">;
  sandboxId: string;
  repoId: Id<"githubRepos">;
};

export function projectPreviewTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const caller = projectCallerOf(credentials.owner);
  if (caller?.role !== "coordinator") return [];
  const { projectId } = caller;

  async function view(): Promise<ProjectPreviewView> {
    const found = await ctx.runQuery(
      internal._projects.preview.coordinatorPreview,
      { projectId },
    );
    if (!found) throw new Error("This project no longer exists");
    return found;
  }

  async function running(
    action: string,
  ): Promise<RunningPreview | ReturnType<typeof toolErrorResult>> {
    const current = await view();
    const sandbox = current.sandbox;
    const active =
      current.state.kind === "ready" ||
      current.state.kind === "syncing" ||
      current.state.kind === "failed";
    if (!sandbox?.sandboxId || !active) {
      return toolErrorResult(
        `The preview is "${current.state.kind}". ${action} needs a running preview: call start_project_preview first.`,
      );
    }
    return {
      view: current,
      sessionId: sandbox.sessionId,
      sandboxId: sandbox.sandboxId,
      repoId: sandbox.repoId,
    };
  }

  function stoppedVm(vmState: string) {
    return toolErrorResult(
      `The preview VM is "${vmState}", not running, so nothing ran. Call start_project_preview first.`,
    );
  }

  return [
    defineTool({
      name: "start_project_preview",
      description: `Start this project's preview: its own sandbox that runs the project branch with the repo's startup and background commands, apart from your sandbox and the session sandboxes. Coordinator only. A running preview is left alone. It pauses when idle; call this again to wake it.

Every start ends in a sync: it pulls the branch head and checks the background commands still run. New commits on the project branch reach a running preview by themselves. After each sync that brings new commits, Eva runs the \`sync\` commands of the repo's .eva/config.json by itself (pending migrations and upsert seeds): do not run them again. When a merged change needs a data command that \`sync\` does not have, start a task that adds it there. Eva never runs the startup commands again in a preview, because they may reset its data; do not run them or a seed that resets data yourself. A failed start or sync wakes you with the last log lines. The reply is the preview state; the start takes a few minutes.`,
      mutating: true,
      input: {},
      handler: async () =>
        guarded(async () => {
          await ctx.runMutation(
            internal._projects.preview.startPreviewForCoordinator,
            { projectId },
          );
          return toolJsonResult(await view());
        }),
    }),

    defineTool({
      name: "use_project_branch",
      description: `Switch this project to its own project branch. Coordinator only. Projects created before project branches send project session PRs to the base branch, so the preview never gets their changes. After this call, new project session PRs target the project branch, and Eva creates it on GitHub from the base if it is missing. PRs already open stay on their base. Safe to call again. Call it before start_project_preview when the project prompt has no "Branches:" rule.`,
      mutating: true,
      input: {},
      handler: async () =>
        guarded(async () =>
          toolJsonResult(
            await ctx.runMutation(
              internal._projects.projectBranch.startProjectBranchForCoordinator,
              { projectId },
            ),
          ),
        ),
    }),

    defineTool({
      name: "run_project_preview_command",
      description: `Run one shell command in this project's preview sandbox, from the repo root, in a login shell (the same tools and env vars as the background commands). Coordinator only. Use it for a check on the project branch, or for a one-time data fix after a sync failed. Eva runs the repo's \`sync\` commands (migrations and upsert seeds) by itself. Never run a command that resets the preview's data. Only on a running preview; it never wakes a paused one.

The reply has the exit code and the output (the last 20,000 characters). "timeoutSeconds" defaults to ${DEFAULT_COMMAND_TIMEOUT_SECONDS} (max ${MAX_COMMAND_TIMEOUT_SECONDS}). Do not start long-running servers here: background commands are restart_project_preview's job.`,
      mutating: true,
      input: {
        command: z.string().min(1).describe("The shell command to run."),
        timeoutSeconds: z
          .number()
          .int()
          .min(1)
          .max(MAX_COMMAND_TIMEOUT_SECONDS)
          .default(DEFAULT_COMMAND_TIMEOUT_SECONDS)
          .describe(
            `How long the command may run (default ${DEFAULT_COMMAND_TIMEOUT_SECONDS}, max ${MAX_COMMAND_TIMEOUT_SECONDS}).`,
          ),
      },
      handler: async ({ command, timeoutSeconds }) =>
        guarded(async () => {
          const preview = await running("Running a command");
          if ("content" in preview) return preview;
          const result = await ctx.runAction(
            internal._projects.previewSync.runPreviewCommand,
            {
              repoId: preview.repoId,
              sandboxId: preview.sandboxId,
              command,
              timeoutSeconds,
            },
          );
          if (!result.running) return stoppedVm(result.vmState);
          return toolJsonResult({
            exitCode: result.exitCode,
            output: result.output,
            truncated: result.truncated,
          });
        }),
    }),

    defineTool({
      name: "get_project_preview_logs",
      description: `The preview state, and the last lines of each background command's log (/tmp/bg-<index>.log) and of the dev server console in this project's preview. Coordinator only. Read it when a sync failed or the preview misbehaves. It never wakes a paused preview. "lines" defaults to ${DEFAULT_LOG_LINES} per log (max ${MAX_LOG_LINES}).`,
      mutating: false,
      input: {
        lines: z
          .number()
          .int()
          .min(1)
          .max(MAX_LOG_LINES)
          .default(DEFAULT_LOG_LINES)
          .describe(
            `Lines per log (default ${DEFAULT_LOG_LINES}, max ${MAX_LOG_LINES}).`,
          ),
      },
      handler: async ({ lines }) =>
        guarded(async () => {
          const preview = await running("Reading logs");
          if ("content" in preview) return preview;
          const result = await ctx.runAction(
            internal._projects.previewSync.readPreviewLogs,
            {
              repoId: preview.repoId,
              sandboxId: preview.sandboxId,
              ownerKey: sandboxOwnerKey({
                kind: "session",
                sessionId: preview.sessionId,
              }),
              lines,
            },
          );
          if (!result.running) return stoppedVm(result.vmState);
          return toolJsonResult({ ...preview.view, logs: result.logs });
        }),
    }),

    defineTool({
      name: "restart_project_preview",
      description: `Relaunch the background commands (for example \`convex dev\`) of this project's running preview, on the latest commit of the project branch. Coordinator only. Uncommitted edits in the preview are lost. Use it when a daemon died, or to try a failed sync again (that also runs the \`sync\` commands again). The relaunch runs in the background: the preview shows "syncing", then "ready" or "failed"; a failure wakes you with the last log lines. It never wakes a paused preview: use start_project_preview for that.`,
      mutating: true,
      input: {},
      handler: async () =>
        guarded(async () => {
          const result = await ctx.runMutation(
            internal._projects.preview.restartPreviewForCoordinator,
            { projectId },
          );
          if (result === "not_running") {
            return toolErrorResult(
              "The preview is not running. Call start_project_preview first.",
            );
          }
          return toolJsonResult({ status: "restart_scheduled", ...(await view()) });
        }),
    }),
  ];
}
