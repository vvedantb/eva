import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { repoBasePath } from "../_githubRepos/helpers";
import { getEvaBaseUrl } from "../_env/webAppUrl";
import {
  entityAccess,
  entityRefArgs,
  entitySummary,
  type EntityRef,
  type EntityTarget,
} from "./entityRef";
import {
  mcpCallAsUser,
  mcpGetContext,
  type McpCredentials,
} from "./toolShared";
import { defineTool, type EvaTool } from "./registry";
import { canonicalPrUrl } from "./sessionRef";
import type { ChatDetails } from "./chatSelfQueries";
import { applyProjectPreviewSandbox } from "./projectPreviewTarget";
import { previewConsoleSessionName } from "../_pty/consoleSessionName";
import { sandboxOwnerKey } from "@eva/shared";
import { ENV_VAR_NAME } from "@eva/shared/envVars";

const DEFAULT_LOG_LINES = 200;
const MAX_LOG_LINES = 2000;

const UNSETTLED_SANDBOX_STATUSES = new Set(["starting", "stopping", "closed"]);

const envVarScope = z.enum(["repo", "team"]);
type EnvVarScope = z.infer<typeof envVarScope>;

const envVarNames = z.array(
  z.object({
    key: z.string(),
    sandboxExclude: z.boolean(),
    seedOnly: z.boolean().optional(),
  }),
);

interface EnvVarRepo {
  repoId: Id<"githubRepos">;
  owner: string;
  name: string;
  rootDirectory?: string;
  teamId?: Id<"teams">;
  other: boolean;
}

const ENV_VAR_REPO_NOTE =
  "Pass repoId or repoName (with app in a monorepo) and no chat to use another repo's env vars; the chat stays your own.";

function envSettingsLink(
  repo: EnvVarRepo,
  scope: EnvVarScope,
): { path: string; url?: string } {
  const path = `${repoBasePath(repo)}/settings/secrets/${scope}`;
  try {
    return { path, url: `${getEvaBaseUrl()}${path}` };
  } catch {
    return { path };
  }
}

function prNumber(prUrl: string | undefined): number | undefined {
  const match = prUrl?.match(/\/pull\/(\d+)/);
  return match ? Number(match[1]) : undefined;
}

function sandboxOwner(target: EntityTarget): Record<string, string> | null {
  const sessionId =
    target.kind === "session" ? target.targetId : target.sandboxSessionId;
  return sessionId === undefined ? null : { kind: "session", sessionId };
}

export function chatSelfTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const tools: EvaTool[] = [];
  const { clerkUserId } = credentials;
  const {
    resolveEntityTarget,
    resolveChat,
    resolveRepoRef,
    assertUserRepoAccess,
  } = entityAccess(ctx, credentials);

  async function runningSandboxId(
    target: EntityTarget,
    action: string,
  ): Promise<string | ReturnType<typeof toolErrorResult>> {
    if (target.sandboxId === undefined || target.sandboxStatus !== "active") {
      return toolErrorResult(
        `This ${target.kind}'s sandbox is "${target.sandboxStatus}". ${action} only runs on an active sandbox; call start_sandbox first, or wait for it to settle.`,
      );
    }
    const vm = await ctx.runAction(
      internal.mcp.chatSelfNodeActions.sandboxVmState,
      { repoId: target.repoId, sandboxId: target.sandboxId },
    );
    if (!vm.running) {
      return toolErrorResult(
        `The VM is "${vm.vmState}", not running, so nothing was run. Call start_sandbox first.`,
      );
    }
    return target.sandboxId;
  }

  async function sessionRow(target: EntityTarget) {
    const sessionId =
      target.kind === "session" ? target.targetId : target.sandboxSessionId;
    return sessionId === undefined
      ? null
      : await ctx.runQuery(internal.sessions.getInternal, { id: sessionId });
  }

  async function resolveChatDetails(
    ref: EntityRef,
  ): Promise<
    | { target: EntityTarget; details: ChatDetails }
    | ReturnType<typeof toolErrorResult>
  > {
    const resolved = await resolveChat(ref);
    if ("content" in resolved) return resolved;
    const { target } = resolved;
    const details = await ctx.runQuery(
      internal.mcp.chatSelfQueries.getChatDetails,
      { kind: target.kind, id: target.targetId, repoId: target.repoId },
    );
    if (!details) {
      return toolErrorResult("That chat or its repo no longer exists.");
    }
    return { target, details };
  }

  async function resolveServiceChat(ref: EntityRef) {
    const chat = await resolveChatDetails(ref);
    if ("content" in chat || chat.target.kind !== "project") return chat;
    return toolErrorResult(
      "A project's coordinator sandbox never runs the app. Its app runs in the project preview sandbox: use start_project_preview, restart_project_preview or run_project_preview_command, or call start_sandbox for the project.",
    );
  }

  async function resolveAppChat(
    ref: EntityRef,
  ): ReturnType<typeof resolveChatDetails> {
    const chat = await resolveChatDetails(ref);
    if ("content" in chat || chat.target.kind !== "project") return chat;
    const view = await ctx.runQuery(
      internal._projects.preview.coordinatorPreview,
      { projectId: chat.target.targetId },
    );
    const sandbox = view?.sandbox ?? null;
    const target = applyProjectPreviewSandbox(chat.target, sandbox);
    if (!sandbox) return { target, details: chat.details };
    const ownerKey = sandboxOwnerKey({
      kind: "session",
      sessionId: sandbox.sessionId,
    });
    return {
      target,
      details: {
        ...chat.details,
        ownerKey,
        consoleTmuxSession: previewConsoleSessionName(ownerKey),
        devPort: sandbox.devPort ?? chat.details.devPort,
      },
    };
  }

  async function resolveEnvVarTarget(
    ref: EntityRef,
  ): Promise<
    | { target: EntityTarget; repo: EnvVarRepo }
    | ReturnType<typeof toolErrorResult>
  > {
    const chat = await resolveChatDetails(ref);
    if ("content" in chat) return chat;
    const { target, details } = chat;
    const own: EnvVarRepo = {
      repoId: target.repoId,
      owner: target.repoOwner,
      name: target.repoName,
      rootDirectory: target.repoRootDirectory,
      teamId: details.repoTeamId,
      other: false,
    };
    const namesChat =
      ref.id !== undefined || ref.prUrl !== undefined || ref.numId !== undefined;
    if (namesChat || (ref.repoId === undefined && ref.repoName === undefined)) {
      return { target, repo: own };
    }

    const { userId } = await mcpGetContext(ctx, clerkUserId);
    const named = await resolveRepoRef(ref, userId);
    if ("content" in named) return named;
    if (named.repoId === target.repoId) return { target, repo: own };
    await assertUserRepoAccess(named.repoId, userId);
    const repo = await ctx.runQuery(
      internal.mcp.chatSelfQueries.getEnvVarRepo,
      { repoId: named.repoId },
    );
    if (!repo) return toolErrorResult("That repo no longer exists.");
    return { target, repo: { ...repo, other: true } };
  }

  tools.push(
    defineTool({
      name: "get_chat_context",
      description: `Everything about the chat you are running in, in one call: what it is (kind, id, number, title, status, Eva path), which repo and branch it works on and off, its main pull request and every other pull request linked to it, linked repos cloned beside it, and how its sandbox is set up — status, dev port and command, the repo's startup and background commands, which optional tabs (desktop, editor, custom app tabs) are on, and the tmux session the Preview Console dev server runs in.

Name no chat and it answers for your own. Use it before guessing at ports, branches or PR numbers. Read-only.`,
      mutating: false,
      input: entityRefArgs,
      handler: async (ref) => {
        const chat = await resolveChatDetails(ref);
        if ("content" in chat) return chat;
        const { target, details } = chat;
        return toolJsonResult({
          ...entitySummary(target),
          status: target.status,
          baseBranch: details.baseBranch,
          pr: details.prUrl
            ? {
                url: details.prUrl,
                number: prNumber(details.prUrl),
                state: details.prState,
              }
            : null,
          pullRequests: details.pullRequests,
          linkedRepos: details.linkedRepos,
          sandbox: {
            status: target.sandboxStatus,
            devPort: details.devPort,
            devCommand: details.devCommand,
            previewPath: details.previewPath,
            startupCommands: details.startupCommands,
            backgroundCommands: details.backgroundCommands,
            previewConsoleTmuxSession: details.consoleTmuxSession,
          },
          tabs: {
            desktop: details.vncEnabled,
            editor: details.vscodeEnabled,
            custom: details.customTabs,
          },
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "get_dev_server_logs",
      description: `The last lines of the chat's Preview Console — the tmux pane Eva runs the app dev server in — plus whether anything is listening on the app port. Use it when the preview is blank, erroring or stuck compiling, before deciding to restart.

Name no chat and it reads your own. A project reads its project preview sandbox, where its app runs. "lines" defaults to ${DEFAULT_LOG_LINES} (max ${MAX_LOG_LINES}). It never wakes a stopped sandbox: when the VM is not running you get a note instead of logs. "portListening" false with a quiet log means the server is not started or crashed; start_dev_server brings it up (restart_project_preview for a project).`,
      mutating: false,
      input: {
        ...entityRefArgs,
        lines: z
          .number()
          .int()
          .min(1)
          .max(MAX_LOG_LINES)
          .default(DEFAULT_LOG_LINES)
          .describe(
            `How many lines of Console history to return (default ${DEFAULT_LOG_LINES}, max ${MAX_LOG_LINES}).`,
          ),
      },
      handler: async ({ lines, ...ref }) => {
        const chat = await resolveAppChat(ref);
        if ("content" in chat) return chat;
        const { target, details } = chat;
        const summary = {
          ...entitySummary(target),
          sandboxStatus: target.sandboxStatus,
          devPort: details.devPort,
          tmuxSession: details.consoleTmuxSession,
        };

        if (
          target.sandboxId === undefined ||
          target.sandboxStatus !== "active"
        ) {
          return toolJsonResult({
            ...summary,
            logs: null,
            note: `This ${target.kind}'s sandbox is "${target.sandboxStatus}", so there is no dev server to read. Call start_sandbox first.`,
          });
        }
        if (details.devPort === undefined) {
          return toolJsonResult({
            ...summary,
            logs: null,
            note: "No dev port is recorded for this chat yet; the sandbox may still be setting up.",
          });
        }

        const result = await ctx.runAction(
          internal.mcp.chatSelfNodeActions.tailDevServerLogs,
          {
            repoId: target.repoId,
            sandboxId: target.sandboxId,
            ownerKey: details.ownerKey,
            devPort: details.devPort,
            lines,
          },
        );
        if (!result.running) {
          return toolJsonResult({
            ...summary,
            logs: null,
            note: `The VM is "${result.vmState}", not running. Logs are not read from a stopped VM because that would wake it; call start_sandbox if you need it.`,
          });
        }
        return toolJsonResult({
          ...summary,
          listenPort: result.listenPort,
          portListening: result.portListening,
          logs: result.output,
          ...(result.consoleSessionExists
            ? {}
            : {
                note: `The Preview Console tmux session does not exist, so no dev server was launched through Eva. Use ${target.kind === "project" ? "restart_project_preview" : "start_dev_server"} to start it.`,
              }),
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "start_dev_server",
      description: `Start the app dev server in the Preview Console, with the chat's own dev command and port. Eva does not start it at sandbox start: it starts when the user opens the Preview tab or preview link, when get_preview_url runs, or when you call this. Use this instead of ever starting your own dev server (no \`pnpm dev &\`, no second server on another port): a server you start yourself is invisible in the Console and fights Eva's for the port.

Name no chat and it starts your own. A server that already listens is left alone ("alreadyRunning": true); pass "restart": true to stop it and relaunch. Refused while the sandbox is starting, stopping or closed, and it never wakes a stopped VM. The reply means the launch was sent, not that the app is up: a cold compile takes 1-2 minutes, so follow with get_dev_server_logs or get_preview_url.`,
      mutating: true,
      input: {
        ...entityRefArgs,
        restart: z
          .boolean()
          .default(false)
          .describe(
            "Stop whatever serves the app port first, then relaunch. Default false.",
          ),
      },
      handler: async ({ restart, ...ref }) => {
        const chat = await resolveServiceChat(ref);
        if ("content" in chat) return chat;
        const { target, details } = chat;

        if (
          target.sandboxId === undefined ||
          UNSETTLED_SANDBOX_STATUSES.has(target.sandboxStatus)
        ) {
          return toolErrorResult(
            `This ${target.kind}'s sandbox is "${target.sandboxStatus}". The dev server only starts on an active sandbox: call start_sandbox, or wait until it is active.`,
          );
        }
        if (details.devPort === undefined || details.devCommand === undefined) {
          return toolErrorResult(
            "No dev command or port is recorded for this chat or its repo, so there is nothing to start. Set them in the repo's app settings.",
          );
        }

        const result = await ctx.runAction(
          internal.mcp.chatSelfNodeActions.startDevServer,
          {
            repoId: target.repoId,
            sandboxId: target.sandboxId,
            ownerKey: details.ownerKey,
            devPort: details.devPort,
            devCommand: details.devCommand,
            rootDirectory: target.repoRootDirectory ?? "",
            restart,
          },
        );
        if (!result.started) {
          return toolErrorResult(
            `The VM is "${result.vmState}", not running, so nothing was started. Call start_sandbox first.`,
          );
        }
        return toolJsonResult({
          ...entitySummary(target),
          alreadyRunning: result.alreadyRunning,
          devPort: details.devPort,
          listenPort: result.listenPort,
          devCommand: details.devCommand,
          note: result.alreadyRunning
            ? "Something already listens on the app port. Pass restart: true to relaunch it."
            : "Launch sent. Give it a minute to compile, then check get_dev_server_logs.",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "list_env_vars",
      description: `The names of the environment variables configured for a repo and its team — names only, never values. Each row says its scope ("repo" or "team") and whether it is excluded from the sandbox (an excluded var exists in Eva but is not in your environment). "envVarRepo" names the repo they belong to.

Name no chat and it lists for your own chat's repo. ${ENV_VAR_REPO_NOTE} Use it to check whether a secret you need exists before asking for it; if it is missing, use request_env_var. The reply includes the Eva settings page where the user manages them.`,
      mutating: false,
      input: entityRefArgs,
      handler: async (ref) => {
        const resolved = await resolveEnvVarTarget(ref);
        if ("content" in resolved) return resolved;
        const { target, repo } = resolved;

        const repoVars = await mcpCallAsUser(
          ctx,
          clerkUserId,
          {
            type: "query",
            path: "repoEnvVars:list",
            args: { repoId: repo.repoId },
          },
          envVarNames,
        );
        const teamVars =
          repo.teamId === undefined
            ? []
            : await mcpCallAsUser(
                ctx,
                clerkUserId,
                {
                  type: "query",
                  path: "teamEnvVars:list",
                  args: { teamId: repo.teamId },
                },
                envVarNames,
              );

        const envVars = [
          ...repoVars.map((row) => ({ ...row, scope: "repo" })),
          ...teamVars.map((row) => ({ ...row, scope: "team" })),
        ].map((row) => ({
          name: row.key,
          scope: row.scope,
          excludedFromSandbox: row.sandboxExclude,
          seedOnly: row.seedOnly ?? false,
        }));

        return toolJsonResult({
          ...entitySummary(target),
          envVarRepo: `${repo.owner}/${repo.name}`,
          envVars,
          count: envVars.length,
          settings: {
            repo: envSettingsLink(repo, "repo"),
            ...(repo.teamId === undefined
              ? {}
              : { team: envSettingsLink(repo, "team") }),
          },
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "request_env_var",
      description: `Ask the user for a secret through a private card in the chat. The card names the key and why you need it, and has a masked field: the value the user types is saved encrypted to Eva's env vars and written into the running sandbox's env file. You never see the value in chat. When the user saves or declines, a chat message tells you; saved vars are in new shells, and \`. /vercel/sandbox/.eva-env.sh\` loads them into an open one.

Use it when list_env_vars shows a secret is missing. Never ask the user to paste a secret into chat, and never put a value here: this tool takes the name only. Name no chat and it posts into your own and saves to its repo. ${ENV_VAR_REPO_NOTE} The card then names that repo, and the value is not written into your sandbox.`,
      mutating: true,
      input: {
        ...entityRefArgs,
        key: z
          .string()
          .regex(
            ENV_VAR_NAME,
            "Must be an env var name: letters, digits and underscores, not starting with a digit.",
          )
          .describe('The variable name, e.g. "STRIPE_SECRET_KEY".'),
        reason: z
          .string()
          .min(1)
          .max(500)
          .describe(
            "One or two sentences on what needs it and what breaks without it. Shown to the user.",
          ),
        scope: envVarScope
          .default("repo")
          .describe(
            'Where it should live: "repo" (that repo only, the default) or "team" (every repo on that repo\'s team).',
          ),
      },
      handler: async ({ key, reason, scope, ...ref }) => {
        const resolved = await resolveEnvVarTarget(ref);
        if ("content" in resolved) return resolved;
        const { target, repo } = resolved;
        if (scope === "team" && repo.teamId === undefined) {
          return toolErrorResult(
            'This repo has no team, so a "team" var has nowhere to live. Use scope "repo".',
          );
        }

        const requestId = await ctx.runMutation(
          internal.envVarRequests.create,
          {
            entityKind: target.kind,
            entityId:
              target.targetId === credentials.entityId
                ? (credentials.chatId ?? target.targetId)
                : target.targetId,
            key,
            reason,
            scope,
            repoId: repo.repoId,
            ...(repo.other ? { otherRepo: `${repo.owner}/${repo.name}` } : {}),
            ...(scope === "team" ? { teamId: repo.teamId } : {}),
            ...(target.sandboxId !== undefined && !repo.other
              ? { sandboxId: target.sandboxId }
              : {}),
          },
        );
        if (requestId === null) {
          return toolErrorResult("That chat no longer exists.");
        }
        return toolJsonResult({
          ...entitySummary(target),
          requestId,
          status: "requested",
          key,
          scope,
          envVarRepo: `${repo.owner}/${repo.name}`,
          settings: envSettingsLink(repo, scope),
          note: "The user has been asked. End your turn or continue with other work; their answer arrives as a chat message.",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "propose_session",
      description: `Recommend that a task runs in a new session, through a card in the chat with two buttons: "New session" and "Do it here". Nothing starts until the user clicks. "New session" opens a session in this chat's repo on the repo's default branch and model, and runs your "brief" as its first message. "Do it here" sends you a chat message telling you to do the work in this chat.

Use it when the user asks for work unrelated to this chat, or when you notice a follow-up that is a task of its own. Do not use it for a correction, a question, the next step of the current work, or anything a few tool calls settle. After calling it, do not start the task yourself; say in one line that you proposed it, then end your turn or continue your current work.

The new session knows nothing about this chat, so the brief must stand alone. Name no chat and the card lands in your own.`,
      mutating: true,
      input: {
        ...entityRefArgs,
        title: z
          .string()
          .min(1)
          .max(80)
          .describe(
            'Short name of the task, shown on the card and used as the session title, e.g. "Fix flaky login test".',
          ),
        reason: z
          .string()
          .min(1)
          .max(300)
          .describe(
            "One sentence on why this is better as its own session. Shown to the user.",
          ),
        brief: z
          .string()
          .min(1)
          .max(8000)
          .describe(
            "The first message of the new session: the task, the files or area, what done looks like, and the background it needs from this chat.",
          ),
      },
      handler: async ({ title, reason, brief, ...ref }) => {
        const resolved = await resolveChat(ref);
        if ("content" in resolved) return resolved;
        const { target } = resolved;

        const proposalId = await ctx.runMutation(
          internal.sessionProposals.create,
          {
            entityKind: target.kind,
            entityId:
              target.targetId === credentials.entityId
                ? (credentials.chatId ?? target.targetId)
                : target.targetId,
            repoId: target.repoId,
            title,
            reason,
            brief,
          },
        );
        if (proposalId === null) {
          return toolErrorResult("That chat no longer exists.");
        }
        return toolJsonResult({
          ...entitySummary(target),
          proposalId,
          status: "proposed",
          note: 'The user sees the card. Do not start this task yourself. If they pick "Do it here", a chat message tells you; if they pick "New session", the new session does the work and you hear nothing.',
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "set_preview_path",
      description: `Point the user's main (first) Preview pane at a route and/or port, the same as typing it into its address bar. Use it to show the user the page you just built ("/settings/billing") or an app on another port.

Name no chat and it steers your own. Pass "path", "port" or both. The choice sticks for that chat. Changing "port" also changes which port Eva treats as the app port for that chat (get_preview_url, start_dev_server), so only set it to a port something is serving.`,
      mutating: true,
      input: {
        ...entityRefArgs,
        path: z
          .string()
          .max(2000)
          .optional()
          .describe('Route to show, e.g. "/dashboard/usage".'),
        port: z
          .number()
          .int()
          .min(1)
          .max(65535)
          .optional()
          .describe("Port to preview, e.g. 3001."),
      },
      handler: async ({ path, port, ...ref }) => {
        if (path === undefined && port === undefined) {
          return toolErrorResult('Pass "path", "port" or both.');
        }
        const chat = await resolveChatDetails(ref);
        if ("content" in chat) return chat;
        const { target } = chat;
        const owner = sandboxOwner(target);
        if (!owner) {
          return toolErrorResult(
            `This ${target.kind} has no sandbox yet. Call start_sandbox first.`,
          );
        }

        if (port !== undefined) {
          await mcpCallAsUser(
            ctx,
            clerkUserId,
            {
              type: "mutation",
              path: "sandboxPanes:setPreviewPort",
              args: { owner, port },
            },
            z.null(),
          );
        }
        if (path !== undefined) {
          await mcpCallAsUser(
            ctx,
            clerkUserId,
            {
              type: "mutation",
              path: "sandboxPanes:setPreviewPath",
              args: { owner, path },
            },
            z.null(),
          );
        }
        return toolJsonResult({
          ...entitySummary(target),
          ...(path !== undefined ? { previewPath: path } : {}),
          ...(port !== undefined ? { previewPort: port } : {}),
          updated: true,
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "restart_background_commands",
      description: `Relaunch the repo's configured background commands — long-running daemons such as \`npx convex dev\` or \`supabase start\` — in the chat's sandbox. Use it when one of them died while the sandbox kept running (get_chat_context lists them; each logs to /tmp/bg-<index>.log). Eva already launches them on every sandbox start and resume, so this is only for recovery.

Every command is relaunched, including healthy ones: each is stopped first (its whole process group, plus any stray Convex backend), then started again, so no duplicate daemons remain. If the VM is wedged, Eva may stop and resume it once.

Name no chat and it relaunches your own. Refused unless the sandbox is active and its VM running; it never wakes a stopped VM, and it errors when the repo has no background commands. The reply lists launch errors. Startup commands (seeds, imports) are not re-run: use rerun_startup_commands.`,
      mutating: true,
      input: entityRefArgs,
      handler: async (ref) => {
        const chat = await resolveServiceChat(ref);
        if ("content" in chat) return chat;
        const { target, details } = chat;

        if (details.backgroundCommands.length === 0) {
          return toolErrorResult(
            "This repo has no background commands configured, so there is nothing to relaunch. Add them in the repo's app settings.",
          );
        }
        const sandboxId = await runningSandboxId(
          target,
          "Relaunching background commands",
        );
        if (typeof sandboxId !== "string") return sandboxId;

        const summary = {
          ...entitySummary(target),
          backgroundCommands: details.backgroundCommands,
        };
        const session = await sessionRow(target);
        const result = await ctx.runAction(
          internal.sandbox.runBackgroundCommands,
          {
            sandboxId,
            repoId: target.repoId,
            ...(session ? { sessionId: session._id } : {}),
          },
        );
        return toolJsonResult({
          ...summary,
          relaunched: result.commandCount,
          errors: result.errors,
          note:
            result.errors.length > 0
              ? "Some commands failed to launch; see errors."
              : "Launched. Check /tmp/bg-<index>.log in the sandbox to confirm each daemon came up.",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "rerun_startup_commands",
      description: `Re-run the repo's startup commands — the one-time setup Eva runs on a fresh sandbox, such as seeding a database, importing data or running migrations — even though they already ran. Use it to recover when a seed or import failed.

WARNING: startup commands can reset, reseed or overwrite the sandbox's local data. If local data might be lost, ask the user before calling this. It is not the fix for a dead daemon; use restart_background_commands for that.

Name no chat and it runs for your own. Only on an active sandbox with a running VM (it never wakes a stopped one), and it errors when the repo has no startup commands. The commands run in the background, each for up to 10 minutes, alongside whatever is already running. The reply means the run was started, not that it finished.`,
      mutating: true,
      input: entityRefArgs,
      handler: async (ref) => {
        const chat = await resolveServiceChat(ref);
        if ("content" in chat) return chat;
        const { target, details } = chat;

        if (details.startupCommands.length === 0) {
          return toolErrorResult(
            "This repo has no startup commands configured, so there is nothing to re-run. Add them in the repo's app settings.",
          );
        }
        const summary = {
          ...entitySummary(target),
          startupCommands: details.startupCommands,
        };

        const sandboxId = await runningSandboxId(
          target,
          "Re-running startup commands",
        );
        if (typeof sandboxId !== "string") return sandboxId;

        await ctx.scheduler.runAfter(0, internal.sandbox.runStartupCommands, {
          sandboxId,
          repoId: target.repoId,
          force: true,
        });
        return toolJsonResult({
          ...summary,
          rerun: "scheduled",
          note: "Startup commands are running in the background. There is no progress signal: check the effect (for example, the seeded data) after a few minutes.",
        });
      },
    }),
  );

  async function ownChat(): Promise<
    EntityTarget | ReturnType<typeof toolErrorResult>
  > {
    const { entityId, entityKind } = credentials;
    if (entityId === undefined || entityKind === undefined) {
      return toolErrorResult(
        "Only an agent running inside an Eva session or project can watch a pull request.",
      );
    }
    const { userId } = await mcpGetContext(ctx, clerkUserId);
    const resolved = await resolveEntityTarget(
      { id: entityId, kind: entityKind },
      userId,
    );
    return "content" in resolved ? resolved : resolved.target;
  }

  function watchPrUrl(prUrl: string | undefined): string | undefined | null {
    return prUrl === undefined ? undefined : canonicalPrUrl(prUrl);
  }
  const BAD_PR_URL =
    'prUrl must be a GitHub pull request link, e.g. "https://github.com/acme/app/pull/12".';

  const watchPrArgs = {
    prUrl: z
      .string()
      .optional()
      .describe(
        "One of this chat's own pull requests. Omit it for the chat's main open pull request.",
      ),
  };

  tools.push(
    defineTool({
      name: "watch_pull_request",
      description: `Watch one of this chat's pull requests. Eva starts this watch by itself when a PR is linked to this chat, so call it only to restart a watch that ended. Eva wakes this chat with a message when something needs you:
- a check newly fails on the PR's head commit,
- a person with write access, a review bot (Codex, CodeRabbit and the like) or an Eva automation comments or reviews (your own comments never wake you),
- the branch starts to conflict with its base branch.
Several changes close together arrive as one message, queued after any turn already running. Act on it, then end your turn; Eva keeps watching.

The watch ends when the PR merges or closes, when you call unwatch_pull_request, after 10 comment-only wakes in a row, after 5 wakes with bot comments and none from a person, or when GitHub cannot read the PR for 15 minutes. Passing checks do not wake you, and the watch does not report the current state: run \`gh pr checks\` when you need it. Only pull requests linked to this chat can be watched.`,
      mutating: true,
      input: watchPrArgs,
      handler: async ({ prUrl }) => {
        const url = watchPrUrl(prUrl);
        if (url === null) return toolErrorResult(BAD_PR_URL);
        const target = await ownChat();
        if ("content" in target) return target;
        const reply = await ctx.runMutation(
          internal._pullRequests.watch.startWatch,
          {
            kind: target.kind,
            id: target.targetId,
            ...(url === undefined ? {} : { prUrl: url }),
          },
        );
        if (!reply.ok) return toolErrorResult(reply.error);
        return toolJsonResult({
          watching: { url: reply.prUrl, number: reply.prNumber },
          note: "Eva wakes this chat on a new failed check, new review feedback or a merge conflict. Passing checks do not wake you; run gh pr checks. End your turn when you have nothing else to do.",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "settle_pr_review",
      description: `Tell Eva what became of the findings of her automatic review of one of this chat's pull requests. Call it once, after you checked every finding against the code. The two numbers must add up to the number of findings. Eva uses them to judge whether the reviews help.`,
      mutating: true,
      input: {
        prUrl: z.string().describe("The pull request the review names."),
        confirmed: z
          .number()
          .int()
          .min(0)
          .describe("Findings that were real: you fixed them or told the person."),
        rejected: z
          .number()
          .int()
          .min(0)
          .describe("Findings that were wrong, not new, or an agreed choice."),
      },
      handler: async ({ prUrl, confirmed, rejected }) => {
        const url = canonicalPrUrl(prUrl);
        if (url === null) return toolErrorResult(BAD_PR_URL);
        const target = await ownChat();
        if ("content" in target) return target;
        const reply = await ctx.runMutation(internal._prReview.functions.settle, {
          kind: target.kind,
          id: target.targetId,
          prUrl: url,
          confirmed,
          rejected,
        });
        if (!reply.ok) return toolErrorResult(reply.error);
        return toolJsonResult({ settled: true });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "unwatch_pull_request",
      description: `Stop watching this chat's pull requests (see watch_pull_request).`,
      mutating: true,
      input: {
        prUrl: z
          .string()
          .optional()
          .describe(
            "One PR to stop watching. Omit to stop every watch on this chat.",
          ),
      },
      handler: async ({ prUrl }) => {
        const url = watchPrUrl(prUrl);
        if (url === null) return toolErrorResult(BAD_PR_URL);
        const target = await ownChat();
        if ("content" in target) return target;
        const stopped = await ctx.runMutation(
          internal._pullRequests.watch.stopWatchForChat,
          {
            kind: target.kind,
            id: target.targetId,
            ...(url === undefined ? {} : { prUrl: url }),
          },
        );
        return toolJsonResult({
          stopped,
          note:
            stopped.length === 0
              ? "No watched pull request matched; nothing changed."
              : "Eva no longer wakes this chat for these pull requests.",
        });
      },
    }),
  );

  return tools;
}
