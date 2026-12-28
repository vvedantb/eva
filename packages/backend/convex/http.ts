import { COMPUTER_RUNNER_LOADER, COMPUTER_RUNNER_SCRIPT } from "./_computers/runnerScript.generated";
import {
  ANSWER_PATH,
  PROGRESS_PATH,
  RUNNER_CODE_PATH,
  RUNNER_PATH,
  SETUP_PATH_PREFIX,
} from "./_computers/runnerPath";
import { computerServer } from "./_computers/server";
import { expiredSetupScript, setupScript } from "./_computers/setupScript";
import { computerProgressSchema } from "@eva/shared/computerProtocol";
import { httpRouter } from "convex/server";
import {
  extractBearerToken,
  registerMcpRoutes,
  sha256Hex,
  timingSafeEqual,
  verifyGithubStyleSignature,
} from "@vvedantb/server";
import { z } from "zod";
import { httpAction, type ActionCtx } from "./_generated/server";
import { registerPreviewCommentRoutes } from "./previewCommentsHttp";
import { internal } from "./_generated/api";
import { SANDBOX_JWT_ISSUER } from "./sandboxAuthConfig";
import { tryGetEvaBaseUrl } from "./_env/webAppUrl";
import {
  CONNECTOR_CALLBACK_PATH,
  CONNECTOR_CLIENT_METADATA_PATH,
  connectorRedirectUri,
  metadataClientId,
  safeConnectorReturnPath,
} from "./_connectors/providers";
import { CONNECTOR_GATEWAY_PATH_PREFIX } from "./_connectors/launchEntry";
import {
  connectorGateway,
  connectorGatewayGet,
} from "./_connectors/gateway";
import { parseHarnessCatalogReport } from "./_harnessSkills/report";
import {
  previewActivityHmacMessage,
  streamingHeartbeatHmacMessage,
} from "./_sandbox_runtime/callbackAuth";
import {
  parseCiCompleted,
  parseCiPassed,
  parsePrCommentActivity,
  parseRepoEvents,
} from "./_automationEvents/events";
import { parseAxiomAlert } from "./_automationEvents/axiomAlert";
import { AXIOM_ALERT_PATH_PREFIX } from "./_automations/alertWebhook";
import { prWatchUrls } from "./_pullRequests/watchEvaluate";
import { hmacSha256Hex } from "./_shared/hmac";
import { isLogoSourcePath } from "./_githubRepos/logo";
import {
  CHANGELOG_EMAIL_RATINGS,
  CHANGELOG_ITEM_VOTES,
  changelogVoteHmacMessage,
} from "./_changelog/entry";
import { buildChangelogVotePageHtml } from "./emailTemplates";
import {
  health,
  mcpHandler,
  oauthMetadata,
  protectedResourceMetadata,
} from "./mcp/native";

const http = httpRouter();
registerPreviewCommentRoutes(http);

function verifyDeployKey(request: Request): boolean {
  const auth = request.headers.get("Authorization");
  if (!auth) return false;
  const expected = process.env.EVA_DEPLOY_KEY;
  if (!expected) return false;
  return timingSafeEqual(auth, `Convex ${expected}`);
}

async function computeScopedHmac(message: string): Promise<string | null> {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) return null;
  return hmacSha256Hex(secret, message);
}

function requiredFormValue(
  params: URLSearchParams,
  key: string,
): string | null {
  const value = params.get(key);
  if (value === null || value.length === 0) return null;
  return value;
}

http.route({
  path: "/api/streaming/heartbeat",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await request.text();
    const params = new URLSearchParams(body);
    const entityId = requiredFormValue(params, "entityId");
    const hmac = requiredFormValue(params, "hmac");
    const touchOnly = params.get("touchOnly") === "1";
    const currentActivity = requiredFormValue(params, "currentActivity");
    if (!entityId || !hmac || (!touchOnly && !currentActivity)) {
      return new Response("Missing required heartbeat fields", {
        status: 400,
      });
    }

    const expected = await computeScopedHmac(
      streamingHeartbeatHmacMessage(entityId),
    );
    if (!expected) {
      return new Response("ENCRYPTION_KEY is not configured", {
        status: 500,
      });
    }
    if (!timingSafeEqual(hmac, expected)) {
      return new Response("Invalid heartbeat signature", { status: 401 });
    }

    const turnId = params.get("turnId");
    if (turnId === null) {
      return Response.json({
        ok: true,
        lease: { status: "terminal", reason: "unknown_turn" },
      });
    }
    const leaseGeneration = Number(params.get("leaseGeneration"));
    if (!Number.isSafeInteger(leaseGeneration) || leaseGeneration <= 0) {
      return new Response("Invalid turn lease generation", { status: 400 });
    }
    const memAvailableMb = params.get("memAvailableMb");
    if (memAvailableMb !== null) {
      console.log(
        `[heartbeat][vm] entityId=${entityId} turnId=${turnId} memAvailableMb=${memAvailableMb} memTotalMb=${params.get("memTotalMb") ?? "?"} swapUsedMb=${params.get("swapUsedMb") ?? "?"} oomKills=${params.get("oomKills") ?? "?"} memGuardKills=${params.get("memGuardKills") ?? "0"} memGuardVictim=${params.get("memGuardVictim") ?? "none"}`,
      );
    }
    const lease = await ctx.runMutation(internal.turns.heartbeat, {
      turnId,
      leaseGeneration,
      entityId,
      touchOnly,
      currentActivity: currentActivity ?? undefined,
      currentContent: params.get("currentContent") ?? "",
      pendingQuestion: params.get("pendingQuestion") ?? undefined,
    });
    const name = params.get("timing");
    const value = Number(params.get("elapsed") ?? NaN);
    if (lease.status === "renewed" && (name === "agentFirstDelta" || name === "agentFirstBlock" || name === "agentDeltaGap" || name === "toolDuration")
        && Number.isSafeInteger(value) && value >= 0 && value <= 86_400_000) {
      await ctx.runMutation(internal.performanceMetrics.backend, { name, value }).catch(() => null);
    }
    return Response.json({ ok: true, lease });
  }),
});

for (const [path, script] of [
  [RUNNER_PATH, COMPUTER_RUNNER_LOADER],
  [RUNNER_CODE_PATH, COMPUTER_RUNNER_SCRIPT],
] as const) {
  http.route({
    path,
    method: "GET",
    handler: httpAction(
      async () =>
        new Response(script, {
          headers: { "content-type": "text/javascript; charset=utf-8" },
        }),
    ),
  });
}

http.route({
  pathPrefix: SETUP_PATH_PREFIX,
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const name = new URL(request.url).pathname.slice(SETUP_PATH_PREFIX.length);
    const token = extractBearerToken(request.headers.get("Authorization")) ?? "";
    const linked = await ctx.runQuery(internal.computers.isLinked, { token });
    const script = linked
      ? setupScript(name, { ...computerServer(), token })
      : expiredSetupScript(name);
    return new Response(script, {
      status: script === null ? 404 : 200,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }),
});

http.route({
  path: PROGRESS_PATH,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const progress = computerProgressSchema.safeParse(await request.json().catch(() => null));
    if (!progress.success) return new Response("Unknown step", { status: 400 });
    await ctx.runMutation(internal.computers.reportInstall, {
      token: extractBearerToken(request.headers.get("Authorization")) ?? "",
      ...progress.data,
    });
    return new Response(null, { status: 204 });
  }),
});

http.route({
  path: ANSWER_PATH,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const command = {
      token: extractBearerToken(request.headers.get("Authorization")) ?? "",
      id: new URL(request.url).searchParams.get("command") ?? "",
    };
    if (!(await ctx.runQuery(internal.computers.awaitsAnswer, command))) {
      return new Response("Unknown command", { status: 404 });
    }
    const file = await ctx.storage.store(await request.blob());
    await ctx.runMutation(internal.computers.answerInFile, { ...command, file });
    return new Response(null, { status: 204 });
  }),
});

http.route({
  path: "/api/preview/activity",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const params = new URLSearchParams(await request.text());
    const sandboxId = requiredFormValue(params, "sandboxId");
    const hmac = requiredFormValue(params, "hmac");
    if (!sandboxId || !hmac) {
      return new Response("Missing required activity fields", { status: 400 });
    }
    const expected = await computeScopedHmac(
      previewActivityHmacMessage(sandboxId),
    );
    if (!expected) {
      return new Response("ENCRYPTION_KEY is not configured", {
        status: 500,
      });
    }
    if (!timingSafeEqual(hmac, expected)) {
      return new Response("Invalid activity signature", { status: 401 });
    }
    await ctx.runMutation(internal._sandbox.activity.touchBySandbox, {
      sandboxId,
      source: "preview-page",
      clerkUserId: params.get("subject") || undefined,
    });
    return Response.json({ ok: true });
  }),
});

http.route({
  path: "/api/harness-skills/report",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const params = new URLSearchParams(await request.text());
    const provider = requiredFormValue(params, "provider");
    const token = requiredFormValue(params, "token");
    const sandboxId = requiredFormValue(params, "sandboxId");
    const repoId = requiredFormValue(params, "repoId");
    if (!provider || !token || !sandboxId || !repoId) {
      return new Response("Missing required catalog report fields", {
        status: 400,
      });
    }

    const report = parseHarnessCatalogReport({
      provider,
      cliVersion: requiredFormValue(params, "cliVersion"),
      skillsJson: requiredFormValue(params, "skills"),
    });
    if (!report) {
      return new Response("Malformed catalog report", { status: 400 });
    }

    const authorized = await ctx.runMutation(
      internal.harnessSkills.consumeReportToken,
      {
        tokenHash: await sha256Hex(token),
        provider: report.provider,
        sandboxId,
        repoId,
      },
    );
    if (!authorized) {
      return new Response("Invalid or expired catalog report token", {
        status: 401,
      });
    }

    await ctx.runMutation(internal.harnessSkills.upsertForProvider, {
      provider: report.provider,
      cliVersion: report.cliVersion,
      commands: report.commands,
    });
    return Response.json({ ok: true });
  }),
});

const envVarsBodySchema = z.object({
  repoId: z.string().min(1),
  userId: z.string().min(1),
});

function parseEnvVarsBody(
  body: unknown,
): { repoId: string; userId: string } | null {
  const parsed = envVarsBodySchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

http.route({
  path: "/api/mcp/env-vars",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!verifyDeployKey(request)) {
      return new Response("Unauthorized", { status: 401 });
    }

    const body: unknown = await request.json();
    const parsed = parseEnvVarsBody(body);
    if (!parsed) {
      return new Response("Invalid request body: repoId and userId required", {
        status: 400,
      });
    }

    const hasAccess: boolean = await ctx.runQuery(
      internal.mcp.queries.checkRepoAccessForUser,
      { repoId: parsed.repoId, userId: parsed.userId },
    );
    if (!hasAccess) {
      return new Response("Access denied", { status: 403 });
    }

    const vars = await ctx.runAction(
      internal.mcp.routes.getDecryptedRepoEnvVars,
      { repoId: parsed.repoId },
    );
    return Response.json(vars);
  }),
});

const gitCredentialsBodySchema = z.object({ path: z.string().optional() });

function parseGitCredentialsPath(body: unknown): string | undefined {
  const parsed = gitCredentialsBodySchema.safeParse(body);
  return parsed.success ? parsed.data.path : undefined;
}

http.route({
  path: "/api/git-credentials",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = extractBearerToken(request.headers.get("Authorization"));
    if (!secret) {
      return new Response("Unauthorized", { status: 401 });
    }
    const body: unknown = await request.json().catch(() => ({}));
    const resolved = await ctx.runQuery(
      internal.sandboxGitCredentials.resolveCredentialRequest,
      { secret, path: parseGitCredentialsPath(body) },
    );
    if (resolved.kind === "denied") {
      console.warn(`[git-credentials][denied] ${resolved.reason}`);
      return new Response("Forbidden", { status: 403 });
    }
    if (resolved.kind === "read_only") {
      const readOnly = await ctx.runAction(
        internal.githubAuth.mintReadOnlyRepoToken,
        {
          installationId: resolved.installationId,
          githubId: resolved.githubId,
          name: resolved.name,
        },
      );
      return Response.json({ username: "x-access-token", ...readOnly });
    }
    if (resolved.kind === "sibling") {
      console.log(
        `[git-credentials][sibling] sandbox=${resolved.sandboxId} user=${resolved.userId} repo=${resolved.owner}/${resolved.name} installation=${resolved.installationId}`,
      );
      const sibling = await ctx.runAction(
        internal.githubAuth.mintSiblingRepoToken,
        {
          installationId: resolved.installationId,
          githubId: resolved.githubId,
          name: resolved.name,
        },
      );
      return Response.json({ username: "x-access-token", ...sibling });
    }
    if (resolved.kind === "linked") {
      console.log(
        `[git-credentials][linked-repo] sandbox=${resolved.sandboxId} repo=${resolved.owner}/${resolved.name} installation=${resolved.installationId}`,
      );
    }

    const credential = await ctx.runAction(
      internal.githubAuth.mintInstallationToken,
      { installationId: resolved.installationId, name: resolved.name },
    );
    return Response.json({ username: "x-access-token", ...credential });
  }),
});

http.route({
  path: "/.well-known/openid-configuration",
  method: "GET",
  handler: httpAction(async () => {
    const siteUrl = SANDBOX_JWT_ISSUER;
    return new Response(
      JSON.stringify({
        issuer: siteUrl,
        jwks_uri: `${siteUrl}/.well-known/jwks.json`,
        id_token_signing_alg_values_supported: ["ES256"],
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=3600",
        },
      },
    );
  }),
});

http.route({
  path: "/.well-known/jwks.json",
  method: "GET",
  handler: httpAction(async () => {
    const jwks = process.env.SANDBOX_JWT_JWKS;
    if (!jwks) {
      return new Response("SANDBOX_JWT_JWKS not configured", { status: 500 });
    }
    return new Response(jwks, {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=3600",
      },
    });
  }),
});

const nullableString = z.string().nullable().catch(null);
const loginObject = z.object({ login: nullableString }).nullable().catch(null);

function parseTimestamp(value: string | null): number | undefined {
  const time = value === null ? NaN : Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

const prWebhookSchema = z.object({
  action: z.string(),
  pull_request: z.object({
    html_url: z.string(),
    merged: z.boolean().nullable().catch(null),
    draft: z.boolean().nullable().catch(null),
    number: z.number().nullable().catch(null),
    title: nullableString,
    updated_at: nullableString,
    merge_commit_sha: nullableString,
    head: z
      .object({
        ref: nullableString,
        sha: nullableString,
        repo: z.object({ full_name: nullableString }).nullable().catch(null),
      })
      .nullable()
      .catch(null),
    base: z.object({ ref: nullableString }).nullable().catch(null),
    user: loginObject,
  }),
  repository: z
    .object({
      name: nullableString,
      full_name: nullableString,
      owner: loginObject,
    })
    .nullable()
    .catch(null),
});

const pushCommitPathsSchema = z.object({
  added: z.array(z.string()).optional().default([]),
  modified: z.array(z.string()).optional().default([]),
  removed: z.array(z.string()).optional().default([]),
});

const pushWebhookSchema = z.object({
  ref: z.string(),
  after: z.string().optional(),
  deleted: z.boolean().optional(),
  repository: z.object({
    name: z.string(),
    owner: z.object({ login: z.string() }),
  }),
  commits: z.array(pushCommitPathsSchema).optional().default([]),
});

const SKILLS_ROOT_PREFIXES = [".agents/skills", ".claude/skills"];
const EVA_CONFIG_ROOT_PREFIXES = [".eva"];

type PushCommit = { added: string[]; modified: string[]; removed: string[] };

function pushMayTouch(
  commits: ReadonlyArray<PushCommit>,
  matches: (path: string) => boolean,
): boolean {
  const paths = commits.flatMap((c) => [...c.added, ...c.modified, ...c.removed]);
  return paths.length === 0 || paths.some(matches);
}

function underRoots(prefixes: ReadonlyArray<string>) {
  return (path: string) =>
    prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

const MAX_ALERT_BODY_BYTES = 256 * 1024;

http.route({
  pathPrefix: AXIOM_ALERT_PATH_PREFIX,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const automationId = new URL(request.url).pathname.slice(
      AXIOM_ALERT_PATH_PREFIX.length,
    );
    const body = await request.text();
    if (body.length > MAX_ALERT_BODY_BYTES) {
      return new Response("Alert body too large", { status: 413 });
    }
    const token = extractBearerToken(request.headers.get("Authorization")) ?? "";

    const parsed = parseAxiomAlert(body);
    if (parsed.kind === "invalid") {
      return new Response("Expected Axiom's default webhook JSON", {
        status: 400,
      });
    }
    const result = await ctx.runMutation(
      internal._automationEvents.dispatch.receiveAlert,
      {
        automationId,
        secretHash: token === "" ? null : await sha256Hex(token),
        alert: parsed.kind === "alert" ? parsed.alert : null,
      },
    );
    switch (result) {
      case "unauthorized":
        return new Response("Invalid secret", { status: 401 });
      case "not_found":
        return new Response("Unknown alert webhook", { status: 404 });
      default:
        return new Response(result, { status: 200 });
    }
  }),
});

async function handleGithubDelivery(
  ctx: ActionCtx,
  event: string | null,
  body: string,
): Promise<void> {
  const repoEvents = parseRepoEvents(
    event ?? "",
    body,
    process.env.GITHUB_APP_SLUG,
  );
  const ciPassed = parseCiPassed(event ?? "", body);
  for (const repoEvent of repoEvents) {
    await ctx.scheduler.runAfter(
      0,
      internal._automationEvents.dispatch.dispatch,
      { event: repoEvent },
    );
  }
  for (const passed of ciPassed) {
    await ctx.scheduler.runAfter(
      0,
      internal._automationEvents.dispatch.noteCiPassed,
      { passed },
    );
  }
  const ciCompleted = parseCiCompleted(event ?? "", body);
  const watchUrls = prWatchUrls(
    parsePrCommentActivity(event ?? "", body),
    ciCompleted,
  );
  if (watchUrls.length > 0) {
    await ctx.scheduler.runAfter(
      0,
      internal._pullRequests.watch.noteActivity,
      { prUrls: watchUrls },
    );
  }
  if (ciCompleted?.kind === "status" && ciCompleted.branches.length > 0) {
    await ctx.scheduler.runAfter(
      0,
      internal._pullRequests.watch.noteHeadStatus,
      {
        owner: ciCompleted.owner,
        name: ciCompleted.name,
        branches: ciCompleted.branches,
      },
    );
  }

  if (event === "pull_request") {
    const parsed = prWebhookSchema.safeParse(JSON.parse(body));
    if (!parsed.success) {
      return;
    }

    const { action, pull_request: pullRequest } = parsed.data;
    const prUrl = pullRequest.html_url;
    if (!action || !prUrl) {
      return;
    }

    const repository = parsed.data.repository;
    const headRepo = pullRequest.head?.repo?.full_name ?? null;
    const baseRepo = repository?.full_name ?? null;
    const headInSameRepo =
      headRepo !== null && baseRepo !== null
        ? headRepo.toLowerCase() === baseRepo.toLowerCase()
        : undefined;
    await ctx.scheduler.runAfter(
      0,
      internal.githubWebhook.handlePullRequestEvent,
      {
        prUrl,
        action,
        draft: pullRequest.draft ?? undefined,
        merged: pullRequest.merged ?? undefined,
        mergeCommitSha: pullRequest.merge_commit_sha ?? undefined,
        title: pullRequest.title ?? undefined,
        updatedAt: parseTimestamp(pullRequest.updated_at),
        headBranch: pullRequest.head?.ref ?? undefined,
        baseBranch: pullRequest.base?.ref ?? undefined,
        repoOwner: repository?.owner?.login ?? undefined,
        repoName: repository?.name ?? undefined,
        headInSameRepo,
      },
    );

    const ARENA_ACTIONS = new Set([
      "opened",
      "reopened",
      "synchronize",
      "ready_for_review",
    ]);
    const headRef = pullRequest.head?.ref;
    const headSha = pullRequest.head?.sha;
    const prNumber = pullRequest.number;
    if (
      ARENA_ACTIONS.has(action) &&
      pullRequest.draft !== true &&
      headInSameRepo === true &&
      repository?.name &&
      repository.owner?.login &&
      headRef &&
      headSha &&
      prNumber !== null
    ) {
      await ctx.scheduler.runAfter(
        0,
        internal.arenaBrowserWorkflow.startPrRuns,
        {
          owner: repository.owner.login,
          name: repository.name,
          prNumber,
          headRef,
          headSha,
        },
      );
    }
  }

  if (event === "push") {
    const parsed = pushWebhookSchema.safeParse(JSON.parse(body));
    if (parsed.success && parsed.data.ref.startsWith("refs/heads/")) {
      const branch = parsed.data.ref.slice("refs/heads/".length);
      await ctx.scheduler.runAfter(
        0,
        internal._pullRequests.watch.noteBasePush,
        {
          owner: parsed.data.repository.owner.login,
          name: parsed.data.repository.name,
          branch,
        },
      );
      await ctx.scheduler.runAfter(
        0,
        internal.githubWebhook.handlePushToBaseBranch,
        {
          owner: parsed.data.repository.owner.login,
          name: parsed.data.repository.name,
          branch,
          touchedSkillsPath: pushMayTouch(
            parsed.data.commits,
            underRoots(SKILLS_ROOT_PREFIXES),
          ),
          touchedEvaConfig: pushMayTouch(
            parsed.data.commits,
            underRoots(EVA_CONFIG_ROOT_PREFIXES),
          ),
          touchedLogo: pushMayTouch(parsed.data.commits, isLogoSourcePath),
        },
      );
      if (parsed.data.deleted !== true) {
        await ctx.scheduler.runAfter(
          0,
          internal.githubWebhook.handlePushToProjectBranch,
          {
            owner: parsed.data.repository.owner.login,
            name: parsed.data.repository.name,
            branch,
            ...(parsed.data.after !== undefined
              ? { commit: parsed.data.after }
              : {}),
          },
        );
      }
    }
  }
}

http.route({
  path: "/api/github/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const signature = request.headers.get("X-Hub-Signature-256");
    const event = request.headers.get("X-GitHub-Event");
    const body = await request.text();

    const secret = process.env.GITHUB_WEBHOOK_SECRET;
    if (!secret) {
      return new Response("GITHUB_WEBHOOK_SECRET not configured", {
        status: 500,
      });
    }

    if (!(await verifyGithubStyleSignature(secret, body, signature))) {
      return new Response("Invalid signature", { status: 401 });
    }

    const deliveryId = request.headers.get("X-GitHub-Delivery");
    if (!deliveryId) {
      return new Response("Missing delivery id", { status: 400 });
    }
    const claimed = await ctx.runMutation(
      internal._github.webhookDeliveries.claim,
      { deliveryId },
    );
    if (!claimed) return new Response("Already handled", { status: 200 });

    try {
      await handleGithubDelivery(ctx, event, body);
    } catch (error) {
      await ctx.runMutation(internal._github.webhookDeliveries.release, {
        deliveryId,
      });
      throw error;
    }
    return new Response("OK", { status: 200 });
  }),
});

function githubAuthReturnUrl(installationId: number | null): string {
  const webAppUrl = tryGetEvaBaseUrl() ?? "";
  return installationId === null
    ? `${webAppUrl}/home`
    : `${webAppUrl}/setup/${installationId}`;
}

function integerParam(params: URLSearchParams, key: string): number | null {
  const raw = params.get(key);
  if (raw === null) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

http.route({
  path: "/api/github/setup",
  method: "GET",
  handler: httpAction(async (_ctx, request) => {
    const params = new URL(request.url).searchParams;
    return Response.redirect(
      githubAuthReturnUrl(integerParam(params, "installation_id")),
      302,
    );
  }),
});

http.route({
  path: "/api/github/oauth/callback",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const params = new URL(request.url).searchParams;
    const state = params.get("state");
    if (!state) {
      return new Response("Missing state", { status: 400 });
    }

    const claim = await ctx.runMutation(
      internal._github.userTokens.consumeOauthState,
      { nonce: state },
    );
    if (!claim) {
      return new Response("Authorization request expired. Start again.", {
        status: 400,
      });
    }

    const code = params.get("code");
    if (!code) {
      return Response.redirect(githubAuthReturnUrl(claim.installationId), 302);
    }

    try {
      await ctx.runAction(internal._github.userAuth.completeUserAuthorization, {
        userId: claim.userId,
        code,
      });
    } catch {
      return Response.redirect(githubAuthReturnUrl(claim.installationId), 302);
    }

    return Response.redirect(githubAuthReturnUrl(claim.installationId), 302);
  }),
});

function connectorAuthReturnUrl(returnPath: string | null): string {
  const webAppUrl = tryGetEvaBaseUrl() ?? "";
  return `${webAppUrl}${safeConnectorReturnPath(returnPath)}`;
}

http.route({
  path: CONNECTOR_CLIENT_METADATA_PATH,
  method: "GET",
  handler: httpAction(async () => {
    const clientId = metadataClientId();
    if (!clientId) return new Response("Not found", { status: 404 });
    return Response.json(
      {
        client_id: clientId,
        client_name: "Eva",
        client_uri: tryGetEvaBaseUrl() ?? undefined,
        redirect_uris: [connectorRedirectUri()],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      { headers: { "Cache-Control": "public, max-age=3600" } },
    );
  }),
});

http.route({
  path: CONNECTOR_CALLBACK_PATH,
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const requestUrl = new URL(request.url);
    const params = requestUrl.searchParams;
    const state = params.get("state");
    if (!state) {
      return new Response("Missing state", { status: 400 });
    }

    const claim = await ctx.runMutation(
      internal._connectors.tokens.consumeOauthState,
      { nonce: state },
    );
    if (!claim) {
      return new Response("Authorization request expired. Start again.", {
        status: 400,
      });
    }

    const code = params.get("code");
    if (!code) {
      return Response.redirect(connectorAuthReturnUrl(claim.returnPath), 302);
    }

    try {
      await ctx.runAction(internal._connectors.oauth.completeAuthorization, {
        userId: claim.userId,
        teamId: claim.teamId,
        provider: claim.provider,
        actor: claim.actor,
        code,
        redirectUri: connectorRedirectUri(),
        codeVerifier: claim.codeVerifier,
      });
    } catch {
      return Response.redirect(connectorAuthReturnUrl(claim.returnPath), 302);
    }

    return Response.redirect(connectorAuthReturnUrl(claim.returnPath), 302);
  }),
});

for (const method of ["POST", "DELETE"] as const) {
  http.route({
    pathPrefix: CONNECTOR_GATEWAY_PATH_PREFIX,
    method,
    handler: connectorGateway,
  });
}
http.route({
  pathPrefix: CONNECTOR_GATEWAY_PATH_PREFIX,
  method: "GET",
  handler: connectorGatewayGet,
});

registerMcpRoutes(http, {
  authorizationServerMetadata: oauthMetadata,
  protectedResourceMetadata,
  endpoints: [{ handler: mcpHandler }],
  health: { handler: health },
});

const changelogLinkFields = {
  run: z.string().min(1),
  user: z.string().min(1),
  sig: z.string().min(1),
};

const changelogFeedbackQuerySchema = z.union([
  z.object({
    ...changelogLinkFields,
    item: z.coerce.number().int().min(0),
    vote: z.enum(CHANGELOG_ITEM_VOTES),
  }),
  z.object({
    ...changelogLinkFields,
    vote: z.enum(CHANGELOG_EMAIL_RATINGS),
  }),
]);

http.route({
  path: "/api/changelog/vote",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const parsed = changelogFeedbackQuerySchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success) {
      return new Response("Invalid vote link", { status: 400 });
    }
    const { run, user, sig } = parsed.data;
    const expected = await computeScopedHmac(
      changelogVoteHmacMessage(run, user),
    );
    const appUrl = tryGetEvaBaseUrl();
    if (!expected || !appUrl) {
      return new Response("ENCRYPTION_KEY or WEB_APP_URL is not configured", {
        status: 500,
      });
    }
    if (!timingSafeEqual(sig, expected)) {
      return new Response("Invalid vote signature", { status: 401 });
    }
    const recorded = await ctx.runMutation(internal.changelog.recordVote, {
      runId: run,
      userId: user,
      itemIndex: "item" in parsed.data ? parsed.data.item : undefined,
      vote: parsed.data.vote,
    });
    return new Response(buildChangelogVotePageHtml({ appUrl, recorded }), {
      status: recorded ? 200 : 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }),
});

export default http;
