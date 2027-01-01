import { toolErrorResult } from "@vvedantb/server";
import type { ActionCtx } from "../_generated/server";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { internal } from "../_generated/api";
import { z } from "zod";
import type { JsonValue } from "../_jev/jsonValue";
import { TASK_MODEL_GUIDE } from "../_sessions/coordinatorRules";
import type { McpCallerOwner, McpEntityKind } from "./projectScope";
import {
  AI_MODEL_OPTIONS,
  findAIModel,
  normalizeAIModel,
  type SystemSender,
} from "../validators";

export { POSTGRES_REPLICA_ENV_KEY } from "../_envVars/documentStore";

const MCP_MODEL_CHOICES = `"opus", "sonnet", "haiku", "fable", or a full Eva model id (${AI_MODEL_OPTIONS.map((option) => option.id).join(", ")})`;

export function mcpModelArg(usage: string) {
  return z
    .string()
    .refine((model) => findAIModel(model) !== undefined, {
      error: (issue) =>
        `Unknown model ${JSON.stringify(issue.input)}. Use ${MCP_MODEL_CHOICES}.`,
    })
    .transform(normalizeAIModel)
    .optional()
    .describe(
      `Model: "opus", "sonnet", "haiku", "fable" or an Eva model id; an unknown value lists them all. ${usage}`,
    );
}

const SESSION_MODEL_USAGE = `The model this session runs on, for this run and every later one. ${TASK_MODEL_GUIDE} Another provider's model (e.g. cursor:grok-4.5) also works, for example when Claude accounts are rate-limited; the session is caught up on its conversation.`;

export const mcpNewSessionModelArg = mcpModelArg(
  `Project coordinator only, and required there. ${SESSION_MODEL_USAGE}`,
);

export const mcpStartSessionModelArg = mcpModelArg(
  `Omit to keep the model the session already has. ${SESSION_MODEL_USAGE}`,
);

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
  client?: string;
  seesPrivate?: boolean;
}

export function mcpClientName(userAgent: string | null): string | undefined {
  return userAgent?.trim().match(/^[A-Za-z][\w.-]{0,39}/)?.[0].toLowerCase();
}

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

export function chatSourceArg(
  kind: McpEntityKind,
  id: string,
): Record<string, string> {
  if (kind === "session") return { kind, sessionId: id };
  return { kind, projectId: id };
}

export const confirmedDeleteArg = z
  .literal(true)
  .describe(
    "Deletion safeguard. Ask the user in chat and get an explicit yes before calling this tool, then pass true. Never set it on your own judgement.",
  );

export async function mcpGetContext(
  ctx: Pick<ActionCtx, "runQuery" | "runAction">,
  clerkUserId: string,
): Promise<{ userId: string }> {
  const user = await ctx.runQuery(internal.auth.getUserByClerkId, {
    clerkId: clerkUserId,
  });
  if (user) return { userId: user._id };
  return ctx.runAction(internal.mcp.nodeActions.getContext, { clerkUserId });
}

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

export async function mcpListUserRepos(
  ctx: ActionCtx,
  userId: string,
): Promise<RepoInfo[]> {
  return ctx.runQuery(internal.mcp.queries.listUserRepos, { userId });
}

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

export const APP_PARAM_DESCRIPTION = `App within a monorepo: its rootDirectory or last segment (e.g. "web"), or "${ROOT_APP_LABEL}" when the repo root is listed. Required when a repo has multiple apps.`;

function selectableAppValue(repo: RepoInfo): string {
  return repo.rootDirectory ?? ROOT_APP_LABEL;
}

function appMatches(repo: RepoInfo, normalizedApp: string): boolean {
  if (!repo.rootDirectory) return ROOT_APP_ALIASES.has(normalizedApp);
  const rootDir = repo.rootDirectory.toLowerCase();
  return rootDir === normalizedApp || rootDir.endsWith(`/${normalizedApp}`);
}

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
      `Repo "${repoName}" does not exist, or you do not have access to it. Your repos: ${available}`,
    );
  }

  return { repo };
}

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
