import { repoBasePath } from "@eva/shared";
import type { DatabaseReader } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { LIST_LIMIT } from "../_shared/readLimits";
import type { RunEmail } from "./emailStatus";
import { getSystemAutomation } from "./systemAutomations";

const EMAIL_STATUSES = ["draft", "sending", "sent", "failed", "discarded"] as const satisfies readonly RunEmail["status"][];

/** The automation's newest email, when it still waits for a person: a draft to send, or one that failed to send. */
export async function latestWaitingEmail(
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

export type InboxEmail = Doc<"inboxScopes">["emails"][number];

export function compactInboxEmail(email: InboxEmail): InboxEmail {
  if (!email.systemKey || email.title === undefined || !getSystemAutomation(email.systemKey)) return email;
  const { title: _title, ...compact } = email;
  return compact;
}

export async function inboxEmails(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<InboxEmail[]> {
  const automations = await db.query("automations")
    .withIndex("by_repo_deleted_creator_email", q =>
      q.eq("repoId", repo._id).eq("deletedAt", undefined).eq("createdBy", userId).eq("sendEmail", true),
    ).take(LIST_LIMIT);
  const emails = await Promise.all(automations.map(async (automation): Promise<InboxEmail | null> => {
    const email = automation.inboxEmail === undefined
      ? await latestWaitingEmail(db, automation._id)
      : automation.inboxEmail;
    if (!email) return null;
    return compactInboxEmail({
      id: automation._id,
      repoId: repo._id,
      title: automation.title,
      systemKey: automation.systemKey,
      href: automation.numId === undefined
        ? undefined
        : `${repoBasePath(repo)}/automations/${automation.numId}/latest`,
      failed: email.status === "failed" ? true : undefined,
      at: email.at,
    });
  }));
  return emails.filter(email => email !== null);
}
