import { v, type Infer } from "convex/values";
import type { GenericDatabaseReader, GenericDatabaseWriter } from "convex/server";
import { authMutation, authQuery, hasRepoAccess } from "./functions";
import {
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import {
  agentUsageLimitFields,
  PROVIDER_PRIMARY_AUTH_KEY,
  usageLimitProviderValidator,
} from "./validators";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { isAccountUsableBy } from "./_userProviderAccounts/sharing";
import { listSelectableAccountsFor } from "./_userProviderAccounts/listing";
import {
  findUsageLimitRow,
  parseUsageLimitRowKey,
  presentReading,
  usageLimitRowIdentity,
  type UsageLimitProvider,
  type UsageLimitRowKey,
} from "./_usageLimits/rows";
import {
  findRepoEnvVarDoc,
  findTeamEnvVarDoc,
} from "./_envVars/documentStore";

type UsageWindow = NonNullable<Doc<"agentUsageLimits">["windows"]>[number];

/** The stored discriminant. Derived from the row so the two cannot drift. */
export type UsageLimitCompleteness = NonNullable<
  Doc<"agentUsageLimits">["completeness"]
>;

const {
  providerAccountId: _accountIsRowIdentity,
  teamId: _teamIsRowIdentity,
  ...usageLimitReadingFields
} = agentUsageLimitFields;

const USAGE_LIMIT_PROVIDER = usageLimitProviderValidator.value;

/** New same-key windows win while unobserved stored windows remain intact. */
export function mergeUsageLimitWindows(
  stored: readonly UsageWindow[] | undefined,
  reported: readonly UsageWindow[] | undefined,
): UsageWindow[] | undefined {
  if (reported === undefined) return stored ? [...stored] : undefined;
  const byKey = new Map((stored ?? []).map((window) => [window.key, window]));
  for (const window of reported) byKey.set(window.key, window);
  return [...byKey.values()];
}

/**
 * Whether a reading may replace the stored row wholesale. Only a complete
 * provider response may: everything else has seen part of the picture, so it is
 * merged. `snapshotComplete` is the pre-discriminant wire form of the same
 * question, honoured for callback bundles that predate `completeness`.
 */
export function isAuthoritativeReading(
  completeness: UsageLimitCompleteness | undefined,
  snapshotComplete: boolean | undefined,
): boolean {
  if (completeness !== undefined) return completeness === "complete";
  return snapshotComplete === true;
}

async function resolveReportKey(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
  reported: {
    provider: UsageLimitProvider;
    providerAccountId?: Id<"userProviderAccounts">;
  },
): Promise<UsageLimitRowKey | null> {
  if (reported.providerAccountId !== undefined) {
    return {
      provider: reported.provider,
      providerAccountId: reported.providerAccountId,
    };
  }
  const repo = await db.get(repoId);
  const teamId = repo?.teamId;
  if (teamId === undefined) return null;
  return { provider: reported.provider, teamId };
}

type ObservedReading = Omit<Doc<"agentUsageLimits">, "_id" | "_creationTime" | "providerAccountId" | "teamId">;

/**
 * Upserts the reading for one credential. Authoritative provider snapshots
 * replace the row so vanished windows are cleared; partial stream observations
 * patch only what they actually observed.
 */
async function upsertReading(
  db: GenericDatabaseWriter<DataModel>,
  key: UsageLimitRowKey,
  observed: ObservedReading,
  snapshotComplete: boolean | undefined,
): Promise<void> {
  const existing = await findUsageLimitRow(db, key);
  const reading = { ...observed, ...usageLimitRowIdentity(key) };
  if (existing) {
    if (isAuthoritativeReading(reading.completeness, snapshotComplete)) {
      await db.replace(existing._id, reading);
      return;
    }
    const carriesReading =
      reading.windows !== undefined ||
      reading.status !== undefined ||
      reading.subscriptionType !== undefined ||
      reading.completeness !== undefined;
    if (!carriesReading) return;
    await db.patch(existing._id, {
      capturedAt: reading.capturedAt,
      ...(reading.completeness === undefined
        ? {}
        : { completeness: reading.completeness }),
      ...(reading.subscriptionType === undefined
        ? {}
        : { subscriptionType: reading.subscriptionType }),
      ...(reading.status === undefined ? {} : { status: reading.status }),
      ...(reading.windows === undefined
        ? {}
        : {
            windows: mergeUsageLimitWindows(
              existing.windows,
              reading.windows,
            ),
          }),
    });
    return;
  }
  await db.insert("agentUsageLimits", reading);
}

/**
 * The sandbox's report of a reading (`upsertReading`).
 *
 * `repoId` stays a required argument because the sandbox callback bundle
 * (`callback-src/runtime/usageLimits.ts`) is a separate esbuild artifact that
 * cannot be redeployed in step with this mutation. It is used and then dropped:
 * it authorises the call, and for a run on the shared credential it names the
 * team whose token that was.
 */
export const report = authMutation({
  args: {
    ...usageLimitReadingFields,
    providerAccountId: agentUsageLimitFields.providerAccountId,
    repoId: v.id("githubRepos"),
    snapshotComplete: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { snapshotComplete, repoId, ...observed } = args;
    if (!(await hasRepoAccess(ctx.db, repoId, ctx.userId))) {
      throw new Error("Not authorized");
    }
    if (observed.providerAccountId) {
      const account = await ctx.db.get(observed.providerAccountId);
      if (
        !account ||
        account.provider !== observed.provider ||
        !(await isAccountUsableBy(ctx.db, account, ctx.userId))
      ) {
        throw new Error("Provider account not found");
      }
    }
    const key = await resolveReportKey(ctx.db, repoId, observed);
    if (key === null) {
      console.log(
        `[usageLimits] dropped a team-credential reading for repo ${repoId}: no team`,
      );
      return null;
    }
    await upsertReading(ctx.db, key, observed, snapshotComplete);
    return null;
  },
});

/**
 * Stores a reading the refresh action fetched itself, for one credential. The
 * action already knows the credential, so it needs no repo to name it.
 */
export const storeRefreshedReadingInternal = internalMutation({
  args: {
    ...usageLimitReadingFields,
    providerAccountId: v.optional(v.id("userProviderAccounts")),
    teamId: v.optional(v.id("teams")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { providerAccountId, teamId, ...observed } = args;
    const key = parseUsageLimitRowKey({
      provider: observed.provider,
      ...(providerAccountId === undefined ? {} : { providerAccountId }),
      ...(teamId === undefined ? {} : { teamId }),
    });
    await upsertReading(ctx.db, key, observed, undefined);
    return null;
  },
});

/**
 * The stored row for one credential, keyed by exactly one of account or team.
 * The refresh action reads it to carry the stored plan name forward: the probe
 * it runs reports numbers and never names the plan.
 */
export const getReadingInternal = internalQuery({
  args: {
    provider: usageLimitProviderValidator,
    providerAccountId: v.optional(v.id("userProviderAccounts")),
    teamId: v.optional(v.id("teams")),
  },
  returns: v.union(
    v.null(),
    v.object({
      subscriptionType: v.optional(v.string()),
      capturedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const existing = await findUsageLimitRow(
      ctx.db,
      parseUsageLimitRowKey(args),
    );
    if (!existing) return null;
    return {
      capturedAt: existing.capturedAt,
      ...(existing.subscriptionType === undefined
        ? {}
        : { subscriptionType: existing.subscriptionType }),
    };
  },
});

const usageLimitCredentialValidator = v.object({
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  teamId: v.optional(v.id("teams")),
  /** For a team credential set on a repo, not the team: the repo that holds it. */
  tokenRepoId: v.optional(v.id("githubRepos")),
  accountLabel: v.string(),
});

type UsageLimitCredential = Infer<typeof usageLimitCredentialValidator>;

/** Most teams one viewer belongs to that the usage card lists. */
const MAX_USAGE_TEAMS = 50;
/** Most repos of one team checked for a repo-level shared token. */
const MAX_TEAM_REPOS_CHECKED = 100;

/**
 * Where a team's shared Claude token lives: the team's env vars (`{}`), one of
 * its repos' env vars (`{ tokenRepoId }`), or nowhere (`null`).
 */
async function sharedClaudeTokenSource(
  db: GenericDatabaseReader<DataModel>,
  teamId: Id<"teams">,
): Promise<{ tokenRepoId?: Id<"githubRepos"> } | null> {
  const key = PROVIDER_PRIMARY_AUTH_KEY[USAGE_LIMIT_PROVIDER];
  const hasKey = (row: Doc<"teamEnvVars"> | Doc<"repoEnvVars"> | null) =>
    row?.vars.some((entry) => entry.key === key) === true;
  if (hasKey(await findTeamEnvVarDoc(db, teamId))) return {};
  const repos = await db
    .query("githubRepos")
    .withIndex("by_team", (q) => q.eq("teamId", teamId))
    .take(MAX_TEAM_REPOS_CHECKED);
  for (const repo of repos) {
    if (hasKey(await findRepoEnvVarDoc(db, repo._id))) {
      return { tokenRepoId: repo._id };
    }
  }
  return null;
}

/**
 * Every Claude credential the viewer may run on: their own and shared Claude
 * accounts, plus the shared token of each team they belong to. Not tied to a
 * repo, so one list serves the app rail and every chat.
 */
async function listUsageLimitCredentials(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<UsageLimitCredential[]> {
  const [accounts, memberships] = await Promise.all([
    listSelectableAccountsFor(ctx, userId),
    ctx.db
      .query("teamMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(MAX_USAGE_TEAMS),
  ]);
  const personal: UsageLimitCredential[] = accounts
    .filter((account) => account.provider === USAGE_LIMIT_PROVIDER)
    .map((account) => ({
      providerAccountId: account._id,
      accountLabel: account.label,
    }));
  const teams = await Promise.all(
    memberships.map(async ({ teamId }): Promise<UsageLimitCredential[]> => {
      const [team, source] = await Promise.all([
        ctx.db.get(teamId),
        sharedClaudeTokenSource(ctx.db, teamId),
      ]);
      if (!team || source === null) return [];
      return [{ teamId, ...source, accountLabel: team.name }];
    }),
  );
  return [...personal, ...teams.flat()];
}

/**
 * Every Claude credential the viewer may run on, each with its current reading.
 *
 * The entries are the credentials, not the rows that happen to exist: a
 * connected account that has never reported still appears, with a null reading,
 * rather than vanishing from the card. And because a reading belongs to the
 * credential, the numbers no longer depend on which repo the card is open in.
 *
 * No row identity is returned. `_id`, the legacy `repoId` and `teamId` are the
 * table's business, and `accountLabel` is resolved on read rather than stored so
 * a rename shows up without rewriting rows.
 */
export const getForViewer = authQuery({
  args: {
    now: v.number(),
  },
  returns: v.array(
    v.object({
      providerAccountId: v.optional(v.id("userProviderAccounts")),
      accountLabel: v.string(),
      reading: v.union(v.null(), v.object(usageLimitReadingFields)),
    }),
  ),
  handler: async (ctx, args) => {
    const credentials = await listUsageLimitCredentials(ctx, ctx.userId);
    return await Promise.all(
      credentials.map(async (credential) => {
        const row = await findUsageLimitRow(
          ctx.db,
          parseUsageLimitRowKey({
            provider: USAGE_LIMIT_PROVIDER,
            providerAccountId: credential.providerAccountId,
            teamId: credential.teamId,
          }),
        );
        return {
          ...(credential.providerAccountId === undefined
            ? {}
            : { providerAccountId: credential.providerAccountId }),
          accountLabel: credential.accountLabel,
          reading: presentReading(row, args.now),
        };
      }),
    );
  },
});

/**
 * The same credential list `getForViewer` shows, for the refresh action to fan
 * out over. Shared rather than rebuilt so the button cannot refresh a different
 * set of credentials from the one the card displays.
 */
export const listRefreshTargetsInternal = internalQuery({
  args: { userId: v.id("users") },
  returns: v.array(usageLimitCredentialValidator),
  handler: async (ctx, args) =>
    await listUsageLimitCredentials(ctx, args.userId),
});

/**
 * Daemon breadcrumb so a failed on-demand refresh shows up in Convex logs
 * instead of only `/tmp/callback-debug.log` on the VM.
 */
export const noteRefreshAttempt = authMutation({
  args: {
    captured: v.boolean(),
    available: v.optional(v.union(v.boolean(), v.null())),
    detail: v.string(),
  },
  returns: v.null(),
  handler: async (_ctx, args) => {
    console.log(
      `[usageLimits] daemon refresh captured=${args.captured} available=${String(args.available ?? "omitted")} ${args.detail}`,
    );
    return null;
  },
});
