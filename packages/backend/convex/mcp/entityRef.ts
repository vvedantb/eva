import { toolErrorResult } from "@vvedantb/server";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { entityHref, projectTaskHref } from "@eva/shared";
import { canonicalPrUrl } from "./sessionRef";
import {
  APP_PARAM_DESCRIPTION,
  matchRepoByName,
  mcpGetContext,
  mcpListUserRepos,
  type McpCredentials,
} from "./toolShared";
import {
  MCP_ENTITY_KINDS,
  projectCallerOf,
  projectTargetRefusal,
  type McpEntityKind,
  type TargetIntent,
} from "./projectScope";

export const ENTITY_KINDS = MCP_ENTITY_KINDS;
export type EntityKind = McpEntityKind;

export const repoRefArgs = {
  repoId: z
    .string()
    .optional()
    .describe(
      "Repo id from list_repos. Or pass repoName.",
    ),
  repoName: z
    .string()
    .optional()
    .describe(
      'Repo name (e.g. "eva" or "vvedantb/eva"), as an alternative to repoId. Resolved against your connected repos.',
    ),
  app: z
    .string()
    .optional()
    .describe(APP_PARAM_DESCRIPTION),
};

export const entityRefArgs = {
  id: z
    .string()
    .optional()
    .describe(
      "The Convex id of the session or project, if you already have it.",
    ),
  prUrl: z
    .string()
    .optional()
    .describe(
      'The pull request the session or project opened, e.g. "https://github.com/vvedantb/eva/pull/664".',
    ),
  numId: z
    .number()
    .optional()
    .describe(
      'The number in the Eva url (42 in ".../sessions/42" or ".../projects/3/42"). Needs "kind" and repoName or repoId as well.',
    ),
  kind: z
    .enum(ENTITY_KINDS)
    .optional()
    .describe(
      'Which surface: "session" (any session, in a project or not) or "project" (a project\'s coordinator chat). Required with numId, since each numbers its own rows; otherwise it just narrows the search.',
    ),
  ...repoRefArgs,
};

export interface RepoRef {
  repoId?: string;
  repoName?: string;
  app?: string;
}

export interface EntityRef extends RepoRef {
  id?: string;
  prUrl?: string;
  numId?: number;
  kind?: EntityKind;
}

export interface EntityTarget {
  kind: EntityKind;
  targetId: string;
  numId?: number;
  title: string;
  status: string;
  prUrl?: string;
  branchName?: string;
  repoId: Id<"githubRepos">;
  repoOwner: string;
  repoName: string;
  repoRootDirectory?: string;
  sandboxStatus: string;
  sandboxId?: string;
  devPort?: number;
  sandboxSessionId?: string;
  projectId?: string;
  projectNumId?: number;
}

export interface EntityLocation {
  kind: EntityKind;
  numId?: number;
  projectNumId?: number;
  repoOwner: string;
  repoName: string;
  repoRootDirectory?: string;
}

export function entityPath(location: EntityLocation): string | undefined {
  if (location.numId === undefined) return undefined;
  const repo = {
    owner: location.repoOwner,
    name: location.repoName,
    rootDirectory: location.repoRootDirectory,
  };
  return location.kind === "session" && location.projectNumId !== undefined
    ? projectTaskHref(repo, location.projectNumId, location.numId)
    : entityHref(location.kind, repo, location.numId);
}

export function entityPreviewPath(
  location: EntityLocation,
): string | undefined {
  const base = entityPath(location);
  if (base === undefined) return undefined;
  return location.kind === "session" ? `${base}/preview` : `${base}/eva/preview`;
}

export interface EntitySummary {
  kind: EntityKind;
  id: string;
  numId?: number;
  title: string;
  repo: string;
  path?: string;
  prUrl?: string;
  branch?: string;
  projectId?: string;
}

export function entitySummary(target: EntityTarget): EntitySummary {
  return {
    kind: target.kind,
    id: target.targetId,
    numId: target.numId,
    title: target.title,
    repo: `${target.repoOwner}/${target.repoName}`,
    path: entityPath(target),
    prUrl: target.prUrl,
    branch: target.branchName,
    ...(target.kind === "session" && target.projectId !== undefined
      ? { projectId: target.projectId }
      : {}),
  };
}

export function withSelfDefault<Ref extends EntityRef>(
  ref: Ref,
  credentials: McpCredentials,
): Ref {
  const named =
    ref.id !== undefined || ref.prUrl !== undefined || ref.numId !== undefined;
  if (named) return ref;
  const { owner } = credentials;
  if (owner !== undefined) {
    return owner.kind === "project"
      ? { ...ref, id: owner.projectId, kind: "project" }
      : { ...ref, id: owner.sessionId, kind: "session" };
  }
  const { entityId, entityKind } = credentials;
  if (entityId === undefined || entityKind === undefined) return ref;
  return { ...ref, id: entityId, kind: entityKind };
}

/**
 * Repo and chat access checks for one MCP caller.
 *
 * `resolveDataRepo` picks the repo a read-only data tool reads, and the person
 * it reads as. A sandbox token cannot vouch for that person: a chat's daemon
 * keeps the token of whoever started it, so a teammate's message can run on the
 * chat owner's token. Another repo's data is therefore authorised against the
 * people who wrote in the open turn. A run without one (an automation) stays on
 * its own repo.
 */
export function entityAccess(ctx: ActionCtx, credentials: McpCredentials) {
  const { scopedRepoId } = credentials;

  async function assertUserRepoAccess(
    repoId: string,
    userId: string,
  ): Promise<void> {
    const hasAccess = await ctx.runQuery(
      internal.mcp.queries.checkRepoAccessForUser,
      { repoId, userId },
    );
    if (!hasAccess) {
      throw new Error("Access denied: you do not have access to this repo.");
    }
  }

  async function assertRepoAccess(
    repoId: string,
    userId: string,
  ): Promise<void> {
    if (scopedRepoId && scopedRepoId !== repoId) {
      throw new Error(
        "Access denied: this token is scoped to a different repository.",
      );
    }
    await assertUserRepoAccess(repoId, userId);
  }

  async function resolveRepoRef(
    ref: RepoRef,
    userId: string,
  ): Promise<{ repoId: string } | ReturnType<typeof toolErrorResult>> {
    if (ref.repoId) return { repoId: ref.repoId };
    if (!ref.repoName) {
      return toolErrorResult(
        "Provide either repoId (from list_repos) or repoName.",
      );
    }
    const repos = await mcpListUserRepos(ctx, userId);
    const matched = matchRepoByName(repos, ref.repoName, ref.app);
    if ("content" in matched) return matched;
    return { repoId: matched.repo.id };
  }

  async function resolveDataRepo(
    ref: RepoRef,
  ): Promise<
    { repoId: string; userId: string } | ReturnType<typeof toolErrorResult>
  > {
    const { userId } = await mcpGetContext(ctx, credentials.clerkUserId);
    const namesRepo =
      ref.repoId !== undefined ||
      ref.repoName !== undefined ||
      ref.app !== undefined;
    if (scopedRepoId !== undefined && !namesRepo) {
      await assertUserRepoAccess(scopedRepoId, userId);
      return { repoId: scopedRepoId, userId };
    }

    const people =
      scopedRepoId !== undefined && credentials.chatId !== undefined
        ? await ctx.runQuery(internal.mcp.queries.openTurnPeople, {
            chatId: credentials.chatId,
          })
        : null;
    const resolved = await resolveRepoRef(ref, people?.askedBy ?? userId);
    if ("content" in resolved) return resolved;
    const { repoId } = resolved;

    if (scopedRepoId === undefined || repoId === scopedRepoId) {
      await assertUserRepoAccess(repoId, userId);
      return { repoId, userId };
    }
    if (people === null) {
      throw new Error(
        "Access denied: only a chat turn that a person started can read another repo's data. This run can read its own repo only.",
      );
    }
    await assertUserRepoAccess(repoId, people.askedBy);
    const steerersHaveAccess = await Promise.all(
      people.steeredBy.map((steererId) =>
        ctx.runQuery(internal.mcp.queries.checkRepoAccessForUser, {
          repoId,
          userId: steererId,
        }),
      ),
    );
    if (steerersHaveAccess.includes(false)) {
      throw new Error(
        "Access denied: a person who added a message to this turn does not have access to this repo.",
      );
    }
    return { repoId, userId: people.askedBy };
  }

  async function resolveEntityTarget(
    ref: EntityRef,
    userId: string,
    intent: TargetIntent = "write",
    includeDeleted = false,
  ): Promise<{ target: EntityTarget } | ReturnType<typeof toolErrorResult>> {
    const { id, prUrl, numId, kind } = ref;
    if (id === undefined && prUrl === undefined && numId === undefined) {
      return toolErrorResult(
        'Name the chat: pass "id", "prUrl", or "numId" with "kind" and "repoName".',
      );
    }
    if (id === undefined && prUrl === undefined && kind === undefined) {
      return toolErrorResult(
        'A numId needs "kind" too ("session" or "project"): each numbers its own rows, so 42 alone is ambiguous.',
      );
    }

    let canonicalPr: string | undefined;
    if (prUrl !== undefined) {
      const parsed = canonicalPrUrl(prUrl);
      if (parsed === null) {
        return toolErrorResult(
          'prUrl must be a GitHub pull request link, e.g. "https://github.com/vvedantb/eva/pull/664".',
        );
      }
      canonicalPr = parsed;
    }

    let scopeRepoId: string | undefined;
    if (id === undefined && canonicalPr === undefined) {
      const repo = await resolveRepoRef(ref, userId);
      if ("content" in repo) return repo;
      scopeRepoId = repo.repoId;
    }

    const target = await ctx.runQuery(
      internal.mcp.queries.resolveChatTargetForUser,
      {
        userId,
        kind,
        id,
        numId,
        prUrl: canonicalPr,
        repoId: scopeRepoId,
        seesPrivate: credentials.seesPrivate,
        includeDeleted,
      },
    );
    if (!target) {
      return toolErrorResult(
        "Nothing matched that reference, or you do not have access to it.",
      );
    }

    await assertUserRepoAccess(target.repoId, userId);

    const refusal = projectTargetRefusal(
      projectCallerOf(credentials.owner),
      target,
      intent,
    );
    if (refusal !== null) return toolErrorResult(refusal);

    return { target };
  }

  async function resolveChat(
    ref: EntityRef,
    intent: TargetIntent = "write",
  ): Promise<{ target: EntityTarget } | ReturnType<typeof toolErrorResult>> {
    const { userId } = await mcpGetContext(ctx, credentials.clerkUserId);
    return resolveEntityTarget(
      withSelfDefault(ref, credentials),
      userId,
      intent,
    );
  }

  return {
    assertRepoAccess,
    assertUserRepoAccess,
    resolveRepoRef,
    resolveDataRepo,
    resolveEntityTarget,
    resolveChat,
  };
}
