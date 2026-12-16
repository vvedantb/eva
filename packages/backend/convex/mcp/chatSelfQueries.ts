import { internalQuery, type QueryCtx } from "../_generated/server";
import { v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { chatEntityKindValidator, prStateValidator } from "../validators";
import { mcpPullRequestValidator, toMcpPullRequests } from "./queries";
import {
  listOwnerPullRequests,
  sessionRepoPullRequest,
  loadTaskPrUrl,
  type PrOwnerRef,
} from "../_pullRequests/store";
import { slugifyAppTabName } from "@eva/shared/appTabSlug";
import { previewConsoleSessionName } from "../_pty/consoleSessionName";
import { sandboxOwnerKey } from "@eva/shared";
import {
  findOwnedSession,
  findWorkSession,
} from "../_sessions/owner";
import { SMALL_SET_LIMIT } from "../_shared/readLimits";
import { loadTaskBaseBranch } from "../_agentTasks/resolveBaseBranch";

const chatDetailsValidator = v.object({
  baseBranch: v.optional(v.string()),
  prUrl: v.optional(v.string()),
  prState: v.optional(prStateValidator),
  devPort: v.optional(v.number()),
  devCommand: v.optional(v.string()),
  previewPath: v.optional(v.string()),
  ownerKey: v.string(),
  consoleTmuxSession: v.string(),
  repoRootDirectory: v.optional(v.string()),
  repoTeamId: v.optional(v.id("teams")),
  startupCommands: v.array(v.string()),
  backgroundCommands: v.array(v.string()),
  vncEnabled: v.boolean(),
  vscodeEnabled: v.boolean(),
  customTabs: v.array(
    v.object({
      name: v.string(),
      slug: v.string(),
      port: v.number(),
      enabled: v.boolean(),
    }),
  ),
  pullRequests: v.array(mcpPullRequestValidator),
  linkedRepos: v.array(
    v.object({
      repo: v.string(),
      path: v.string(),
      branch: v.string(),
      baseBranch: v.string(),
      prUrl: v.optional(v.string()),
      prState: v.optional(prStateValidator),
      devPort: v.optional(v.number()),
      devCommand: v.optional(v.string()),
    }),
  ),
});

export type ChatDetails = Infer<typeof chatDetailsValidator>;

type ChatOwnerFields = Pick<
  ChatDetails,
  "baseBranch" | "prUrl" | "prState" | "devPort" | "devCommand" | "previewPath"
> & { ownerKey: string; owner: PrOwnerRef };

async function ownerFields(
  ctx: QueryCtx,
  kind: Infer<typeof chatEntityKindValidator>,
  id: string,
): Promise<ChatOwnerFields | null> {
  if (kind === "session") {
    const sessionId = ctx.db.normalizeId("sessions", id);
    const session = sessionId ? await ctx.db.get(sessionId) : null;
    if (!session) return null;
    return {
      owner: { kind: "session", sessionId: session._id },
      ownerKey: sandboxOwnerKey({ kind: "session", sessionId: session._id }),
      baseBranch: session.baseBranch,
      prUrl: session.prUrl,
      prState: session.prState,
      devPort: session.devPort,
      devCommand: session.devCommand,
      previewPath: session.previewPath,
    };
  }
  if (kind === "task") {
    const taskId = ctx.db.normalizeId("agentTasks", id);
    const task = taskId ? await ctx.db.get(taskId) : null;
    if (!task) return null;
    const [session, baseBranch, prUrl] = await Promise.all([
      findWorkSession(ctx.db, task),
      loadTaskBaseBranch(ctx.db, task),
      loadTaskPrUrl(ctx.db, task),
    ]);
    if (!session) return null;
    return {
      owner: { kind: "task", taskId: task._id },
      ownerKey: sandboxOwnerKey({ kind: "session", sessionId: session._id }),
      baseBranch,
      prUrl,
      prState: task.prState,
      devPort: session.devPort,
      devCommand: session.devCommand,
      previewPath: session.previewPath,
    };
  }
  const projectId = ctx.db.normalizeId("projects", id);
  const project = projectId ? await ctx.db.get(projectId) : null;
  if (!project) return null;
  const session = await findOwnedSession(ctx.db, {
    kind: "project",
    projectId: project._id,
  });
  if (!session) return null;
  return {
    owner: { kind: "project", projectId: project._id },
    ownerKey: sandboxOwnerKey({ kind: "session", sessionId: session._id }),
    baseBranch: project.baseBranch,
    prUrl: project.prUrl,
    prState: project.prState,
    devPort: session.devPort,
    devCommand: session.devCommand,
    previewPath: session.previewPath,
  };
}

function linkedRepoRow(
  link: Doc<"sessionRepos">,
  prs: readonly Doc<"pullRequests">[],
) {
  const pr = sessionRepoPullRequest(prs, link._id);
  return {
    repo: `${link.owner}/${link.name}`,
    path: link.path,
    branch: link.branchName,
    baseBranch: link.baseBranch,
    prUrl: pr?.prUrl,
    prState: pr?.state,
    devPort: link.devPort,
    devCommand: link.devCommand,
  };
}

/**
 * Everything `get_chat_context`, `get_dev_server_logs` and
 * `start_dev_server` need about one chat beyond what `resolveEntityTarget`
 * returns. The entity's own dev port/command win over the repo defaults, the
 * same precedence the Preview pane uses.
 */
export const getChatDetails = internalQuery({
  args: {
    kind: chatEntityKindValidator,
    id: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.union(v.null(), chatDetailsValidator),
  handler: async (ctx, { kind, id, repoId }): Promise<ChatDetails | null> => {
    const sessionId =
      kind === "session" ? ctx.db.normalizeId("sessions", id) : null;
    const [fields, repo, tabs, links] = await Promise.all([
      ownerFields(ctx, kind, id),
      ctx.db.get(repoId),
      ctx.db
        .query("appTabs")
        .withIndex("by_repo", (q) => q.eq("repoId", repoId))
        .take(SMALL_SET_LIMIT),
      sessionId
        ? ctx.db
            .query("sessionRepos")
            .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
            .take(SMALL_SET_LIMIT)
        : [],
    ]);
    if (!fields || !repo) return null;
    const { owner: prOwner, ...owner } = fields;
    const prs = await listOwnerPullRequests(ctx.db, prOwner);

    return {
      ...owner,
      devPort: owner.devPort ?? repo.devPort,
      devCommand: owner.devCommand ?? repo.devCommand,
      consoleTmuxSession: previewConsoleSessionName(owner.ownerKey),
      repoRootDirectory: repo.rootDirectory,
      repoTeamId: repo.teamId,
      startupCommands: repo.startupCommands ?? [],
      backgroundCommands: repo.backgroundCommands ?? [],
      vncEnabled: repo.sessionsVncEnabled === true,
      vscodeEnabled: repo.sessionsVscodeEnabled === true,
      customTabs: tabs
        .sort((a, b) => a.order - b.order)
        .map((tab) => ({
          name: tab.name,
          slug: slugifyAppTabName(tab.name),
          port: tab.port,
          enabled: tab.enabled,
        })),
      pullRequests: toMcpPullRequests(prs),
      linkedRepos: links.map((link) => linkedRepoRow(link, prs)),
    };
  },
});

/**
 * The repo an env var tool names with repoId/repoName, for `list_env_vars` and
 * `request_env_var` when it is not the chat's own. Callers check access first.
 */
export const getEnvVarRepo = internalQuery({
  args: { repoId: v.string() },
  returns: v.union(
    v.object({
      repoId: v.id("githubRepos"),
      owner: v.string(),
      name: v.string(),
      rootDirectory: v.optional(v.string()),
      teamId: v.optional(v.id("teams")),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repoId = ctx.db.normalizeId("githubRepos", args.repoId);
    const repo = repoId === null ? null : await ctx.db.get(repoId);
    if (!repo) return null;
    return {
      repoId: repo._id,
      owner: repo.owner,
      name: repo.name,
      rootDirectory: repo.rootDirectory,
      teamId: repo.teamId,
    };
  },
});
