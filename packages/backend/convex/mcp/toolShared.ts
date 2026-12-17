import { toolErrorResult } from "@vvedantb/server";
import type { ActionCtx } from "../_generated/server";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { internal } from "../_generated/api";
import { z } from "zod";
import type { JsonValue } from "../_jev/jsonValue";
import type { McpCallerOwner } from "./projectScope";
import {
  AI_MODEL_OPTIONS,
  findAIModel,
  normalizeAIModel,
  type SystemSender,
} from "../validators";

const MCP_MODEL_CHOICES = `"opus", "sonnet", "haiku", "fable", or a full Eva model id (${AI_MODEL_OPTIONS.map((option) => option.id).join(", ")})`;

/**
 * A model pick on any MCP tool: a short Claude name or any id or legacy alias
 * in Eva's catalog (`AI_MODEL_ALIASES`), parsed to its canonical `AIModel`.
 * An unknown string fails with the list, instead of silently running on the
 * default. A pick from another provider is allowed: the next turn inserts the
 * handoff alert and catches that provider up (`_shared/modelHandoff.ts`).
 */
export function mcpModelArg(usage: string) {
  return z
    .string()
    .refine((model) => findAIModel(model) !== undefined, {
      error: (issue) =>
        `Unknown model ${JSON.stringify(issue.input)}. Use ${MCP_MODEL_CHOICES}.`,
    })
    .transform(normalizeAIModel)
    .optional()
    .describe(`Model: ${MCP_MODEL_CHOICES}. ${usage}`);
}

/** The project coordinator's model pick for a task, with the routing rule it reads where it decides. */
export const mcpTaskModelArg = mcpModelArg(
  "Project coordinator only: the model this task runs on, for this run and every later one. Default (omit): the project's default task model, named in your prompt. An Opus task above the project's Opus cap waits for a free slot. Use opus only for backend, multi-file or risky changes; fable for planning-heavy or design work with open questions. Another provider's model (e.g. cursor:grok-4.5) also works, for example when Claude accounts are rate-limited; the task is caught up on its conversation.",
);

/**
 * Which AI account runs a turn: the caller's own, a teammate's shared one, or
 * Team. One definition so every tool that starts a turn names it the same way.
 */
export function mcpAccountArg(whenOmitted: string) {
  return z
    .string()
    .optional()
    .describe(
      `Which AI account runs the turn: the account owner's first name (e.g. "Sam" for a teammate's shared account), an account id, or "team". ${whenOmitted} An unknown name fails with the list of accounts you can use.`,
    );
}

export interface McpCredentials {
  clerkUserId: string;
  scopedRepoId?: string;
  entityId?: string;
  entityKind?: "session";
  chatId?: string;
  aveThreadId?: string;
  owner?: McpCallerOwner;
  /** The MCP client's product name from its User-Agent, e.g. "claude-code". */
  client?: string;
}

/**
 * The product name at the start of a User-Agent ("claude-code/2.1.0 (cli)" →
 * "claude-code"), lowercased. Keeps only the name, not versions or platform
 * details. Undefined when the header is missing or does not start with one.
 */
export function mcpClientName(userAgent: string | null): string | undefined {
  return userAgent?.trim().match(/^[A-Za-z][\w.-]{0,39}/)?.[0].toLowerCase();
}

/**
 * The queue a chat tool acts on, or undefined when the chat has no session
 * yet (so nothing can be queued). A session daemon's own session means its own
 * chat. A quick task or project queues on the main chat of the session it
 * owns, so pass that session: the server maps a session id to its Main chat.
 * The task or project id itself is not a queue parent and fails validation.
 */
export function queueParentId(
  target: { kind: string; targetId: string; sandboxSessionId?: string },
  credentials: McpCredentials,
): string | undefined {
  if (target.kind !== "session") return target.sandboxSessionId;
  const ownSession = target.targetId === credentials.entityId;
  return ownSession && credentials.chatId
    ? credentials.chatId
    : target.targetId;
}

export interface RepoInfo {
  id: string;
  owner: string;
  name: string;
  rootDirectory: string | null;
  mcpRootPrompt: string | null;
  hidden: boolean;
}

function cleanErrorMessage(error: Error): string {
  const uncaught = /Uncaught Error: ([^\n]*)/.exec(error.message);
  return uncaught ? uncaught[1] : error.message;
}

/**
 * Turns a backend error thrown inside a tool (typically from mcpCallAsUser)
 * into a tool error the agent can read, optionally with a recovery hint.
 * `run` may return something other than a tool result (a check that passed);
 * only a thrown error becomes the tool error.
 */
export async function guarded<T = CallToolResult>(
  run: () => Promise<T>,
  hint?: string,
): Promise<T | CallToolResult> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const message = cleanErrorMessage(error);
    return toolErrorResult(hint ? `${message}. ${hint}` : message);
  }
}

/**
 * Calls one public Eva function (e.g. "automations:runNow") as the MCP caller,
 * so the tool inherits the same auth and repo-access checks the web UI hits.
 * The reply is parsed at this boundary with the caller's schema.
 */
export async function mcpCallAsUser<T>(
  ctx: ActionCtx,
  clerkUserId: string,
  call: {
    type: "query" | "mutation" | "action";
    path: string;
    args: Record<string, JsonValue>;
  },
  schema: z.ZodType<T>,
): Promise<T> {
  const raw = await ctx.runAction(internal.mcp.nodeActions.callAsUser, {
    clerkUserId,
    type: call.type,
    path: call.path,
    argsJson: JSON.stringify(call.args),
  });
  return schema.parse(JSON.parse(raw));
}

/**
 * The `source` arg Eva's docs and artifacts mutations take to link a record to
 * the chat (session, quick task or project) it came from.
 */
export function chatSourceArg(
  kind: "session" | "task" | "project",
  id: string,
): Record<string, string> {
  if (kind === "session") return { kind, sessionId: id };
  if (kind === "task") return { kind, taskId: id };
  return { kind, projectId: id };
}

/**
 * Required on every tool that deletes or irreversibly removes something. The
 * agent must ask the user in chat first; the literal makes skipping that a
 * visible choice rather than a default.
 */
export const confirmedDeleteArg = z
  .literal(true)
  .describe(
    "Deletion safeguard. Ask the user in chat and get an explicit yes before calling this tool, then pass true. Never set it on your own judgement.",
  );

/** Resolves the caller's Eva user id (creating the row on first contact). */
export async function mcpGetContext(
  ctx: ActionCtx,
  clerkUserId: string,
): Promise<{ userId: string }> {
  return ctx.runAction(internal.mcp.nodeActions.getContext, { clerkUserId });
}

/**
 * The Manager Ave thread a watch should wake: Ave's own run carries it, any
 * other caller falls back to the user's live thread. `undefined` when the user
 * has never opened Ave — nothing to wake, and creating one here would start
 * spending model turns the user never asked for.
 */
export async function resolveAveThreadId(
  ctx: ActionCtx,
  credentials: McpCredentials,
): Promise<string | undefined> {
  if (credentials.aveThreadId !== undefined) return credentials.aveThreadId;
  const { userId } = await mcpGetContext(ctx, credentials.clerkUserId);
  const threadId = await ctx.runQuery(
    internal._ave.threads.getLiveThreadIdForUser,
    { userId },
  );
  return threadId ?? undefined;
}

/** Lists every repo the user can reach (own + team). */
export async function mcpListUserRepos(
  ctx: ActionCtx,
  userId: string,
): Promise<RepoInfo[]> {
  return ctx.runQuery(internal.mcp.queries.listUserRepos, { userId });
}

/** `owner/name` for a plain repo, `owner/name/app` for one app of a monorepo. */
export function repoRefLabel(repo: {
  owner: string;
  name: string;
  rootDirectory?: string | null;
}): string {
  if (!repo.rootDirectory) return `${repo.owner}/${repo.name}`;
  const app = repo.rootDirectory.split("/").pop() ?? repo.rootDirectory;
  return `${repo.owner}/${repo.name}/${app}`;
}

const ROOT_APP_LABEL = "(root)";
const ROOT_APP_ALIASES = new Set([ROOT_APP_LABEL, "root", ".", "/"]);

/** Shared `.describe()` text for every MCP tool's `app` parameter. */
export const APP_PARAM_DESCRIPTION = `App within a monorepo: its rootDirectory or last segment (e.g. "web"), or "${ROOT_APP_LABEL}" when the repo root is listed. Required when a repo has multiple apps.`;

function selectableAppValue(repo: RepoInfo): string {
  return repo.rootDirectory ?? ROOT_APP_LABEL;
}

function appMatches(repo: RepoInfo, normalizedApp: string): boolean {
  if (!repo.rootDirectory) return ROOT_APP_ALIASES.has(normalizedApp);
  const rootDir = repo.rootDirectory.toLowerCase();
  return rootDir === normalizedApp || rootDir.endsWith(`/${normalizedApp}`);
}

/**
 * Picks one visible repo out of the user's repos by name, disambiguating
 * monorepo apps by `rootDirectory` (`(root)` selects a visible entry without
 * one). Hidden repos are never matched or listed, so tasks land only where the
 * user works in Eva. Never guesses when `app` is omitted. Pure so both the
 * repo-scoped and orchestrator tools can share it.
 */
export function matchRepoByName(
  repos: RepoInfo[],
  repoName: string,
  app: string | undefined,
): { repo: RepoInfo } | ReturnType<typeof toolErrorResult> {
  const normalizedInput = repoName.toLowerCase();
  const normalizedApp = app?.toLowerCase();
  const visible = repos.filter((r) => !r.hidden);

  const nameMatches = visible.filter((r) => {
    const fullName = `${r.owner}/${r.name}`.toLowerCase();
    return (
      fullName === normalizedInput || r.name.toLowerCase() === normalizedInput
    );
  });

  let repo: RepoInfo | undefined;
  if (nameMatches.length === 0) {
    repo = undefined;
  } else if (nameMatches.length === 1) {
    repo = nameMatches[0];
  } else if (normalizedApp) {
    repo = nameMatches.find((r) => appMatches(r, normalizedApp));
    if (!repo) {
      const apps = nameMatches.map(selectableAppValue).join(", ");
      return toolErrorResult(
        `Multiple apps found for "${repoName}" but none matched app "${app}". Available apps: ${apps}`,
      );
    }
  } else {
    const apps = nameMatches.map(selectableAppValue).join(", ");
    return toolErrorResult(
      `Multiple apps found for "${repoName}". Specify the "app" parameter to disambiguate. Available apps: ${apps}`,
    );
  }

  if (!repo) {
    const available = visible.map(repoRefLabel).join(", ");
    return toolErrorResult(
      `Repo "${repoName}" not found. Your repos: ${available}`,
    );
  }

  return { repo };
}

/** The sender an MCP send stores, so the chat's system line can name it. */
export async function mcpCallerSender(
  ctx: ActionCtx,
  credentials: McpCredentials,
): Promise<SystemSender | undefined> {
  const sender = await ctx.runQuery(internal.mcp.queries.mcpCallerSender, {
    aveThreadId: credentials.aveThreadId,
    chatId: credentials.chatId,
    sessionId: credentials.entityId,
  });
  return sender ?? undefined;
}
