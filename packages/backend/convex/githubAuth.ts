"use node";

import { Octokit } from "octokit";
import { createAppAuth } from "@octokit/auth-app";
import { ConvexError, v } from "convex/values";
import { internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  ensurePkcs8PrivateKey,
  normalizePemKey,
} from "./githubPrivateKeyFormat";

export { normalizePemKey } from "./githubPrivateKeyFormat";

export function buildGitHubRepoUrl(
  owner: string,
  repo: string,
  token: string,
): string {
  return `https://x-access-token:${token}@github.com/${owner}/${repo}.git`;
}

export function buildGitHubExtraHeader(token: string): string {
  return `AUTHORIZATION: basic ${Buffer.from(
    `x-access-token:${token}`,
  ).toString("base64")}`;
}

export function getGitHubCredentials() {
  const appId = process.env.GITHUB_APP_ID;
  const rawKey = process.env.GITHUB_PRIVATE_KEY;
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!appId || !rawKey) {
    throw new Error("GitHub App credentials not configured");
  }
  return {
    appId,
    privateKey: ensurePkcs8PrivateKey(normalizePemKey(rawKey)),
    clientId: clientId ?? "",
    clientSecret: clientSecret ?? "",
  };
}

let sharedAppAuth: ReturnType<typeof createAppAuth> | null = null;

function appAuth(): ReturnType<typeof createAppAuth> {
  sharedAppAuth ??= createAppAuth(getGitHubCredentials());
  return sharedAppAuth;
}

/** Short-lived access token for a GitHub App installation (cached per process). */
export async function getInstallationToken(
  installationId: number,
): Promise<string> {
  const installationAuth = await appAuth()({
    type: "installation",
    installationId,
  });
  return installationAuth.token;
}

function siblingRepoInstallationAuth(
  installationId: number,
  repo: { githubId: number | undefined; name: string },
) {
  return appAuth()({
    type: "installation",
    installationId,
    permissions: { contents: "write", metadata: "read" },
    ...(repo.githubId !== undefined
      ? { repositoryIds: [repo.githubId] }
      : { repositoryNames: [repo.name] }),
  });
}

const MAX_LIMIT_WAIT_SECONDS = 10;
type LimitHandler = (
  retryAfter: number,
  request: { method: string; url: string },
  octokit: Octokit,
  retryCount: number,
) => boolean;

/** GitHub's hourly limit is used up. The message is written for the user. */
export class GitHubLimitError extends ConvexError<string> {
  readonly resetsInMs: number;
  constructor(resetsInMs: number) {
    const minutes = Math.ceil(resetsInMs / 60_000);
    super(
      `GitHub's limit is used up. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    );
    this.resetsInMs = resetsInMs;
  }
}

/** For `.catch`: an optional read falls back to `value`, but a used-up limit still throws. */
export function fallbackUnlessLimited<T>(value: T): (error: Error) => T {
  return (error) => {
    if (error instanceof GitHubLimitError) throw error;
    return value;
  };
}

const fetchWithUsedUpLimitAs403 = async (url: string, init?: RequestInit) => {
  const response = await fetch(url, init);
  return response.status === 429 &&
    response.headers.get("x-ratelimit-remaining") === "0" &&
    !response.headers.has("retry-after")
    ? new Response(response.body, { status: 403, headers: response.headers })
    : response;
};

/**
 * Octokit's default sleeps until the hourly limit resets, up to an hour, and
 * Convex kills the action first. This client waits only for a near reset and
 * otherwise throws `GitHubLimitError`. The secondary limit keeps the default.
 * A used-up limit sent as 429 is read as 403, because Octokit's retry plugin
 * repeats a 429 for 14 s before the throttling plugin sees it.
 */
export function createOctokit(
  options: ConstructorParameters<typeof Octokit>[0],
): Octokit {
  const resetsInMs = new WeakMap<object, number>();
  const onRateLimit: LimitHandler = (retryAfter, request, { log }, retryCount) => {
    log.warn(`GitHub limit used up for ${request.method} ${request.url}, resets in ${retryAfter} s`);
    if (retryCount === 0 && retryAfter <= MAX_LIMIT_WAIT_SECONDS) return true;
    resetsInMs.set(request, retryAfter * 1000);
    return false;
  };
  const onSecondaryRateLimit: LimitHandler = (_after, request, { log }, retryCount) => {
    log.warn(`SecondaryRateLimit detected for request ${request.method} ${request.url}`);
    return retryCount === 0;
  };
  const octokit = new Octokit({
    ...options,
    request: { fetch: fetchWithUsedUpLimitAs403 },
    throttle: { onRateLimit, onSecondaryRateLimit },
  });
  octokit.hook.error("request", (error, request) => {
    const wait = resetsInMs.get(request);
    throw wait === undefined ? error : new GitHubLimitError(wait);
  });
  return octokit;
}

export async function getInstallationOctokit(
  installationId: number,
): Promise<Octokit> {
  const token = await getInstallationToken(installationId);
  return createOctokit({ auth: token });
}

/**
 * Loads a repo without an access check and builds an installation Octokit for
 * it. Internal fetchers only; public actions check access first.
 */
export async function getRepoOctokit(
  ctx: Pick<ActionCtx, "runQuery">,
  repoId: Id<"githubRepos">,
): Promise<{ repo: Doc<"githubRepos">; octokit: Octokit }> {
  const repo = await ctx.runQuery(internal.githubRepos.getInternal, {
    id: repoId,
  });
  if (!repo) throw new Error("Repo not found");
  const octokit = await getInstallationOctokit(repo.installationId);
  return { repo, octokit };
}

export function getAppOctokit(): Octokit {
  const creds = getGitHubCredentials();
  return createOctokit({
    authStrategy: createAppAuth,
    auth: creds,
  });
}

const sandboxGitCredentialValidator = v.object({
  token: v.string(),
  expiresAt: v.number(),
});

export function toSandboxGitCredential(auth: { token: string; expiresAt: string }) {
  return {
    token: auth.token,
    expiresAt: Math.floor(Date.parse(auth.expiresAt) / 1000),
  };
}

export const mintInstallationToken = internalAction({
  args: { installationId: v.number(), name: v.string() },
  returns: sandboxGitCredentialValidator,
  handler: async (_ctx, args) => {
    return await mintSandboxGitToken(args.installationId, { kind: "write", repo: { name: args.name } });
  },
});

/**
 * What a sandbox may do with GitHub. Every sandbox pushes its own work
 * (`write`: a repository-scoped token), except a project coordinator's
 * (plan decision 6): it only reads one repository (`read`: contents and
 * metadata read, scoped to that repository), and GitHub refuses its push.
 * Who gets `read` is decided by `isReadOnlySandboxOwner` (`_sessions/owner.ts`).
 */
export type SandboxGitAccess =
  | { kind: "write"; repo?: { githubId?: number; name: string } }
  | { kind: "read"; repo: { githubId?: number; name: string } }
  | { kind: "none" };

type RepoGitAccess = Exclude<SandboxGitAccess, { kind: "none" }>;

export const SANDBOX_GIT_WRITE: SandboxGitAccess = { kind: "write" };

/**
 * The one minting rule for a GitHub token a sandbox holds: the env token
 * written at create (`createSandbox`), the clone token, the runner's refresh
 * (`github:getInstallationTokenAction`) and the credential helper's answer
 * for a coordinator (`/api/git-credentials`).
 */
export async function mintSandboxGitToken(
  installationId: number,
  access: RepoGitAccess,
): Promise<{ token: string; expiresAt: number }> {
  const { repo } = access;
  if (!repo) throw new Error("Sandbox Git credentials require a repository");
  return toSandboxGitCredential(
    await appAuth()({
      type: "installation",
      installationId,
      ...(access.kind === "read" ? { permissions: { contents: "read", metadata: "read" } as const } : {}),
      ...(repo.githubId !== undefined
        ? { repositoryIds: [repo.githubId] }
        : { repositoryNames: [repo.name] }),
    }),
  );
}

/**
 * A read-only token for one repository: what a project coordinator's
 * credential helper gets (`mintSandboxGitToken` with `read`).
 */
export const mintReadOnlyRepoToken = internalAction({
  args: {
    installationId: v.number(),
    githubId: v.optional(v.number()),
    name: v.string(),
  },
  returns: sandboxGitCredentialValidator,
  handler: async (_ctx, args) => {
    return await mintSandboxGitToken(args.installationId, {
      kind: "read",
      repo: { githubId: args.githubId, name: args.name },
    });
  },
});

export const mintSiblingRepoToken = internalAction({
  args: {
    installationId: v.number(),
    githubId: v.optional(v.number()),
    name: v.string(),
  },
  returns: sandboxGitCredentialValidator,
  handler: async (_ctx, args) => {
    return toSandboxGitCredential(
      await siblingRepoInstallationAuth(args.installationId, {
        githubId: args.githubId,
        name: args.name,
      }),
    );
  },
});
