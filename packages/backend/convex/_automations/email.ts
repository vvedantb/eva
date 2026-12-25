import { getEvaBaseUrl } from "../_env/webAppUrl";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import { marked } from "marked";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type DatabaseReader,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { internal } from "../_generated/api";
import {
  CHANGELOG_AUTOMATION_TITLE,
  parseChangelog,
  type ChangelogFeedback,
} from "../_changelog/entry";
import {
  buildAutomationEmailHtml,
  buildChangelogEmailHtml,
  type EmailVideo,
} from "../emailTemplates";
import { authMutation, authQuery } from "../functions";
import { createNotification } from "../notifications";
import { repoBasePath } from "@eva/shared";
import { findChangelogAutomation } from "../changelog";
import {
  collectEmailRecipientsAmong,
  collectProductUpdateRecipients,
} from "../users";
import { loadRunWithAccess } from "./helpers";
import { canResendRunEmail, type RunEmail } from "./emailStatus";
import { runVideoPosterUrl } from "./video";
import { resolveAutomationDoc } from "./systemAutomations";

const MAX_SUBJECT_CHARS = 200;
const CONVEX_ACTION_LIMIT_MS = 10 * 60_000;
const DELIVERY_TIMEOUT_MS = CONVEX_ACTION_LIMIT_MS + 5 * 60_000;

export function renderAutomationEmail(opts: {
  automationTitle: string;
  body: string;
  publishedAt: number;
  appUrl: string;
  recipientName?: string;
  video: EmailVideo | undefined;
  feedbackUrl: (feedback: ChangelogFeedback) => string;
}): string {
  const changelog =
    opts.automationTitle === CHANGELOG_AUTOMATION_TITLE
      ? parseChangelog(opts.body)
      : null;
  if (changelog) {
    return buildChangelogEmailHtml({
      appUrl: opts.appUrl,
      changelog,
      publishedAt: opts.publishedAt,
      video: opts.video,
      feedbackUrl: opts.feedbackUrl,
    });
  }
  return buildAutomationEmailHtml({
    recipientName: opts.recipientName,
    appUrl: opts.appUrl,
    contentHtml: marked.parse(opts.body, { async: false }),
    publishedAt: opts.publishedAt,
    heading: opts.automationTitle,
    video: opts.video,
  });
}

async function runVideoPath(
  db: DatabaseReader,
  run: Doc<"automationRuns">,
  automation: Doc<"automations">,
): Promise<string | undefined> {
  if (automation.title === CHANGELOG_AUTOMATION_TITLE) {
    return run.video?.status === "published" ? "/whats-new" : undefined;
  }
  const readyOrOnItsWay = run.video
    ? run.video.status !== "failed"
    : automation.makeVideo === true;
  if (!readyOrOnItsWay || automation.numId === undefined) return undefined;
  const repo = await db.get(automation.repoId);
  return repo
    ? `${repoBasePath(repo)}/automations/${automation.numId}/latest`
    : undefined;
}

async function emailVideo(
  ctx: Pick<QueryCtx, "db" | "storage">,
  run: Doc<"automationRuns">,
  automation: Doc<"automations">,
): Promise<EmailVideo | undefined> {
  const path = await runVideoPath(ctx.db, run, automation);
  return path === undefined
    ? undefined
    : { path, posterUrl: await runVideoPosterUrl(ctx.storage, run) };
}

async function collectRunEmailRecipients(
  db: DatabaseReader,
  automation: Doc<"automations">,
) {
  if (
    automation.title === CHANGELOG_AUTOMATION_TITLE &&
    (await findChangelogAutomation(db))?._id === automation._id
  ) {
    return await collectProductUpdateRecipients(db);
  }
  const repo = await db.get(automation.repoId);
  if (!repo) return [];
  const teamId = repo.teamId;
  if (teamId === undefined) {
    return await collectEmailRecipientsAmong(
      db,
      repo.connectedBy ? [repo.connectedBy] : [],
    );
  }
  const members = await readAllPages((cursor) =>
    pagedReader(db)
      .query("teamMembers")
      .withIndex("by_team", (q) => q.eq("teamId", teamId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return await collectEmailRecipientsAmong(
    db,
    members.map((member) => member.userId),
  );
}

async function countSuccessfulRuns(
  db: DatabaseReader,
  automationId: Id<"automations">,
): Promise<number> {
  const runs = await readAllPages((cursor) =>
    pagedReader(db)
      .query("automationRuns")
      .withIndex("by_automation_and_status", (q) =>
        q.eq("automationId", automationId).eq("status", "success"),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return runs.length;
}

const EMAIL_STATUSES = ["draft", "sending", "sent", "failed", "discarded"] as const satisfies readonly RunEmail["status"][];

/** The automation's newest email, when it still waits for a person: a draft to send, or one that failed to send. */
export async function waitingRunEmail(
  db: DatabaseReader,
  automationId: Id<"automations">,
): Promise<{ status: "draft" | "failed"; at: number } | null> {
  const newestByStatus = await Promise.all(
    EMAIL_STATUSES.map((status) =>
      db
        .query("automationRuns")
        .withIndex("by_automation_and_email_status", (q) =>
          q.eq("automationId", automationId).eq("email.status", status),
        )
        .order("desc")
        .first(),
    ),
  );
  const newest = newestByStatus
    .filter((run) => run !== null)
    .sort((a, b) => b._creationTime - a._creationTime)[0];
  const status = newest?.email?.status;
  return newest && (status === "draft" || status === "failed")
    ? { status, at: newest.finishedAt ?? newest.startedAt }
    : null;
}

async function sendEmail(
  ctx: MutationCtx,
  runId: Id<"automationRuns">,
  email: RunEmail,
): Promise<void> {
  const attempt = (email.attempt ?? 0) + 1;
  const reachedSomeone = email.status === "sent";
  await ctx.db.patch(runId, { email: { ...email, status: "sending", attempt } });
  await ctx.scheduler.runAfter(
    0,
    internal.automationEmail.sendAutomationEmail,
    { runId, attempt, reachedSomeone },
  );
  await ctx.scheduler.runAfter(
    DELIVERY_TIMEOUT_MS,
    internal.automations.finishRunEmail,
    { runId, attempt, outcome: { status: "failed" } },
  );
}

/**
 * Records how one attempt at a `sending` email ended. The first outcome wins,
 * so the timeout that `sendEmail` schedules only settles an attempt that never
 * reported, and never a later attempt.
 */
export const finishRunEmail = internalMutation({
  args: {
    runId: v.id("automationRuns"),
    attempt: v.number(),
    outcome: v.object({
      status: v.union(v.literal("sent"), v.literal("failed")),
      undeliveredUserIds: v.optional(v.array(v.id("users"))),
    }),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (run?.email?.status !== "sending" || run.email.attempt !== args.attempt) {
      return null;
    }
    await ctx.db.patch(args.runId, {
      email: { ...run.email, undeliveredUserIds: undefined, ...args.outcome },
    });
    return null;
  },
});

export async function queueRunEmail(
  ctx: MutationCtx,
  run: Doc<"automationRuns">,
  automation: Doc<"automations">,
): Promise<void> {
  if (!run.resultSummary || run.email !== undefined) return;
  const title = resolveAutomationDoc(automation).title;
  const edition = await countSuccessfulRuns(ctx.db, automation._id);
  const email: RunEmail = {
    status: "draft",
    subject: `${title} #${edition}`,
    body: run.resultSummary,
  };

  if (automation.emailAutoSend === true) {
    await sendEmail(ctx, run._id, email);
    return;
  }

  await ctx.db.patch(run._id, { email });
  const repo = await ctx.db.get(automation.repoId);
  await createNotification(ctx, {
    userId: automation.createdBy,
    title: `Email draft ready: ${title}`,
    message: "Review and send it from the automation's latest run.",
    repoId: automation.repoId,
    href:
      repo && automation.numId !== undefined
        ? `${repoBasePath(repo)}/automations/${automation.numId}/latest`
        : undefined,
  });
}

async function loadDraft(
  db: DatabaseReader,
  userId: Id<"users">,
  runId: Id<"automationRuns">,
): Promise<RunEmail> {
  const { run } = await loadRunWithAccess(db, userId, runId);
  if (run.email?.status !== "draft") {
    throw new Error("This email is no longer a draft");
  }
  return run.email;
}

/** Changes only the fields it is given: subject and body save on their own. */
export const updateRunEmail = authMutation({
  args: {
    runId: v.id("automationRuns"),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const draft = await loadDraft(ctx.db, ctx.userId, args.runId);
    const subject = args.subject?.trim() ?? draft.subject;
    const body = args.body ?? draft.body;
    if (subject.length === 0) throw new Error("The subject is empty");
    if (subject.length > MAX_SUBJECT_CHARS) {
      throw new Error(`The subject is over ${MAX_SUBJECT_CHARS} characters`);
    }
    if (body.trim().length === 0) throw new Error("The body is empty");
    await ctx.db.patch(args.runId, {
      email: { ...draft, subject, body },
    });
    return null;
  },
});

export const sendRunEmail = authMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const draft = await loadDraft(ctx.db, ctx.userId, args.runId);
    await sendEmail(ctx, args.runId, draft);
    return null;
  },
});

/** Sends an email again, only to the people its last attempt did not reach. */
export const resendRunEmail = authMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { run } = await loadRunWithAccess(ctx.db, ctx.userId, args.runId);
    if (!run.email || !canResendRunEmail(run.email)) {
      throw new Error("This email has nobody left to send to");
    }
    await sendEmail(ctx, args.runId, run.email);
    return null;
  },
});

export const discardRunEmail = authMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const draft = await loadDraft(ctx.db, ctx.userId, args.runId);
    await ctx.db.patch(args.runId, {
      email: { ...draft, status: "discarded" },
    });
    return null;
  },
});

export const previewRunEmail = authQuery({
  args: { runId: v.id("automationRuns") },
  returns: v.union(
    v.null(),
    v.object({ html: v.string(), recipientCount: v.number() }),
  ),
  handler: async (ctx, args) => {
    const { run, automation } = await loadRunWithAccess(
      ctx.db,
      ctx.userId,
      args.runId,
    );
    if (!run.email) return null;
    const [viewer, recipients, video] = await Promise.all([
      ctx.db.get(ctx.userId),
      collectRunEmailRecipients(ctx.db, automation),
      emailVideo(ctx, run, automation),
    ]);
    return {
      html: renderAutomationEmail({
        automationTitle: resolveAutomationDoc(automation).title,
        body: run.email.body,
        publishedAt: run.finishedAt ?? run.startedAt,
        appUrl: getEvaBaseUrl(),
        recipientName: viewer?.firstName ?? viewer?.fullName,
        video,
        feedbackUrl: () => "#",
      }),
      recipientCount: recipients.length,
    };
  },
});

export const getRunForEmail = internalQuery({
  args: { runId: v.id("automationRuns") },
  returns: v.union(
    v.object({
      subject: v.string(),
      body: v.string(),
      publishedAt: v.number(),
      video: v.optional(
        v.object({ path: v.string(), posterUrl: v.optional(v.string()) }),
      ),
      automationTitle: v.string(),
      recipients: v.array(
        v.object({
          userId: v.id("users"),
          email: v.string(),
          name: v.optional(v.string()),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run || run.email?.status !== "sending") return null;
    const automation = await ctx.db.get(run.automationId);
    if (!automation) return null;
    const { undeliveredUserIds } = run.email;
    const [recipients, video] = await Promise.all([
      collectRunEmailRecipients(ctx.db, automation),
      emailVideo(ctx, run, automation),
    ]);
    return {
      subject: run.email.subject,
      body: run.email.body,
      publishedAt: run.finishedAt ?? run.startedAt,
      video,
      automationTitle: resolveAutomationDoc(automation).title,
      recipients:
        undeliveredUserIds === undefined
          ? recipients
          : recipients.filter((person) => undeliveredUserIds.includes(person.userId)),
    };
  },
});
