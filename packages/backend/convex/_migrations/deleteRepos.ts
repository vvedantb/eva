import { invalidateInboxScope } from "../_inboxScope";
import { deleteRepoRow } from "../repoUtils";
import { clearProviderVars } from "../_envVars/documentStore";
import { runBadge } from "../_automations/runStatus";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { v } from "convex/values";
import { deleteChatLogEntries } from "../chatLog";
import { deleteProjectEstimates } from "../_projects/ledger";
import { listSessionChats } from "../_sessionChats/helpers";
import { deleteChatRows } from "../_sessionChats/purge";
import { deleteLog } from "../_logs/resultEvents";
import { projectMeter } from "../_logs/projectMeter";
import { projectSources } from "../_chatSource/projectSessions";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

const STEPS = [
  "projects",
  "tasks",
  "sessions",
  "docs",
  "snapshots",
  "automations",
  "flatTables",
  "repoLinks",
  "repo",
] as const;

type Step = (typeof STEPS)[number];

function nextStep(current: Step): Step | null {
  const idx = STEPS.indexOf(current);
  if (idx === -1 || idx === STEPS.length - 1) return null;
  return STEPS[idx + 1];
}

const stepValidator = v.union(
  v.literal("projects"),
  v.literal("tasks"),
  v.literal("sessions"),
  v.literal("docs"),
  v.literal("snapshots"),
  v.literal("automations"),
  v.literal("flatTables"),
  v.literal("repoLinks"),
  v.literal("repo"),
);

export const deleteRepoStep = internalMutation({
  args: {
    repoId: v.id("githubRepos"),
    step: stepValidator,
    totalDeleted: v.number(),
    repoLabel: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { repoId, step, totalDeleted, repoLabel }) => {
    const repo = await ctx.db.get(repoId);
    if (step !== "repo" && repo === null) {
      console.log(
        `[cleanup] ${repoLabel}: repo already deleted, skipping remaining steps`,
      );
      return null;
    }

    let deleted = 0;

    switch (step) {
      case "projects": {
        const projects = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("projects")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const project of projects) {
          deleted += await deleteChatLogEntries(ctx, {
            kind: "project",
            projectId: project._id,
          });
          deleted += await deleteProjectEstimates(ctx, project._id);
          const [meter, sources] = await Promise.all([
            projectMeter(ctx.db, project._id),
            projectSources(ctx.db, project._id),
          ]);
          if (meter) await ctx.db.delete(meter._id);
          if (sources) await ctx.db.delete(sources._id);
          await ctx.db.delete(project._id);
          deleted++;
        }
        break;
      }

      case "tasks": {
        const summaries = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("agentTaskRunSummaries")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const summary of summaries) {
          await ctx.db.delete(summary._id);
          deleted++;
        }
        const runs = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("taskRuns")
            .withIndex("by_repo_and_finishedAt", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const run of runs) {
          await ctx.db.delete(run._id);
          deleted++;
        }
        break;
      }

      case "sessions": {
        const sessions = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("sessions")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const session of sessions) {
          const chats = await listSessionChats(ctx.db, session._id);
          for (const parentId of [session._id, ...chats.map((c) => c._id)]) {
            deleted += (await deleteChatRows(ctx, parentId)).deleted;
          }
          const draftUsers = new Set([
            session.userId,
            ...chats.flatMap((c) => (c.createdBy ? [c.createdBy] : [])),
          ]);
          for (const userId of draftUsers) {
            const drafts = await readAllPages((cursor) =>
              pagedReader(ctx.db)
                .query("drafts")
                .withIndex("by_user_and_session", (q) =>
                  q.eq("userId", userId).eq("sessionId", session._id),
                )
                .paginate({ cursor, numItems: READ_PAGE_SIZE }),
            );
            for (const draft of drafts) {
              await ctx.db.delete(draft._id);
              deleted++;
            }
          }
          for (const chat of chats) {
            if (chat.agentRosterId) await ctx.db.delete(chat.agentRosterId);
            await ctx.db.delete(chat._id);
            deleted++;
          }

          const links = await readAllPages((cursor) =>
            pagedReader(ctx.db)
              .query("sessionRepos")
              .withIndex("by_session", (q) => q.eq("sessionId", session._id))
              .paginate({ cursor, numItems: READ_PAGE_SIZE }),
          );
          for (const link of links) {
            await ctx.db.delete(link._id);
            deleted++;
          }

          deleted += await deleteChatLogEntries(ctx, {
            kind: "session",
            sessionId: session._id,
          });
          if (session.projectActivityId) await ctx.db.delete(session.projectActivityId);
          await ctx.db.delete(session._id);
          deleted++;
        }
        break;
      }

      case "docs": {
        const docs = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("docs")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const doc of docs) {
          const evalReports = await readAllPages((cursor) =>
            pagedReader(ctx.db)
              .query("evaluationReports")
              .withIndex("by_doc", (q) => q.eq("docId", doc._id))
              .paginate({ cursor, numItems: READ_PAGE_SIZE }),
          );
          for (const e of evalReports) {
            await ctx.db.delete(e._id);
            deleted++;
          }
          if (doc.listEntryId) await ctx.db.delete(doc.listEntryId);
          await ctx.db.delete(doc._id);
          deleted++;
        }
        break;
      }

      case "snapshots": {
        const snapshots = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("repoSnapshots")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const snapshot of snapshots) {
          const builds = await readAllPages((cursor) =>
            pagedReader(ctx.db)
              .query("snapshotBuilds")
              .withIndex("by_repo_snapshot", (q) =>
                q.eq("repoSnapshotId", snapshot._id),
              )
              .paginate({ cursor, numItems: READ_PAGE_SIZE }),
          );
          for (const b of builds) {
            await ctx.db.delete(b._id);
            deleted++;
          }
          await ctx.db.delete(snapshot._id);
          deleted++;
        }
        const contents = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("preparedContents")
            .withIndex("by_repo_and_computer", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const { _id } of contents) {
          await ctx.db.delete(_id);
          deleted++;
        }
        break;
      }

      case "automations": {
        const automations = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("automations")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const automation of automations) {
          const runs = await readAllPages((cursor) =>
            pagedReader(ctx.db)
              .query("automationRuns")
              .withIndex("by_automation", (q) =>
                q.eq("automationId", automation._id),
              )
              .paginate({ cursor, numItems: READ_PAGE_SIZE }),
          );
          for (const r of runs) {
            if (r.activityLogId) await ctx.db.delete(r.activityLogId);
            await ctx.db.delete(r._id);
            deleted++;
          }
          const badge = await runBadge(ctx.db, automation._id);
          if (badge) await ctx.db.delete(badge._id);
          await ctx.db.delete(automation._id);
          if (automation.sendEmail) await invalidateInboxScope(ctx, automation.createdBy);
          deleted++;
        }
        break;
      }

      case "flatTables": {
        const repoSkills = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("repoSkills")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const skill of repoSkills) {
          const content = await ctx.db
            .query("repoSkillContents")
            .withIndex("by_skill", (q) => q.eq("skillId", skill._id))
            .unique();
          if (content) {
            await ctx.db.delete(content._id);
            deleted++;
          }
        }
        for (const row of repoSkills) {
          await ctx.db.delete(row._id);
          deleted++;
        }
        const notifications = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("notifications")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const row of notifications) {
          await ctx.db.delete(row._id);
          deleted++;
        }
        const repoEnvVars = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("repoEnvVars")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        await clearProviderVars(ctx.db, repoId);
        for (const row of repoEnvVars) {
          await ctx.db.delete(row._id);
          deleted++;
        }
        const evaluationReports = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("evaluationReports")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const row of evaluationReports) {
          await ctx.db.delete(row._id);
          deleted++;
        }
        const prReviews = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("prReviews")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const row of prReviews) {
          await ctx.db.delete(row._id);
          deleted++;
        }
        const logs = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("logs")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const row of logs) {
          await deleteLog(ctx, row);
          deleted++;
        }
        break;
      }

      case "repoLinks": {
        const links = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("sessionRepos")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const link of links) {
          const session = await ctx.db.get(link.sessionId);
          if (session) {
            const remaining = (session.linkedRepoCount ?? 1) - 1;
            await ctx.db.patch(link.sessionId, {
              linkedRepoCount: remaining > 0 ? remaining : undefined,
            });
          }
          await ctx.db.delete(link._id);
          deleted++;
        }

        const groups = await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("repoGroups")
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        );
        for (const group of groups) {
          if (group.primaryRepoId === repoId) {
            await ctx.db.delete(group._id);
            deleted++;
            continue;
          }
          if (!group.linkedRepoIds.includes(repoId)) continue;
          const linkedRepoIds = group.linkedRepoIds.filter(
            (id) => id !== repoId,
          );
          if (linkedRepoIds.length === 0) {
            await ctx.db.delete(group._id);
            deleted++;
            continue;
          }
          await ctx.db.patch(group._id, {
            linkedRepoIds,
            updatedAt: Date.now(),
            seededSnapshotName: undefined,
            seededFingerprint: undefined,
          });
        }
        break;
      }

      case "repo": {
        if (repo !== null) {
          await deleteRepoRow(ctx, repo);
          deleted++;
        }
        const grand = totalDeleted + deleted;
        console.log(
          `[cleanup] ${repoLabel}: DONE — deleted ${grand} documents total`,
        );
        return null;
      }
    }

    const running = totalDeleted + deleted;
    console.log(
      `[cleanup] ${repoLabel}: step "${step}" — deleted ${deleted} docs (running total: ${running})`,
    );

    const next = nextStep(step);
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.deleteRepoStep, {
        repoId,
        step: next,
        totalDeleted: running,
        repoLabel,
      });
    }

    return null;
  },
});

async function scheduleRepoDeletions(
  ctx: MutationCtx,
  targets: Doc<"githubRepos">[],
): Promise<void> {
  for (const repo of targets) {
    const label = `${repo.owner}/${repo.name}${repo.rootDirectory ? ` (${repo.rootDirectory})` : ""}`;
    await ctx.scheduler.runAfter(0, internal.migrations.deleteRepoStep, {
      repoId: repo._id,
      step: STEPS[0],
      totalDeleted: 0,
      repoLabel: label,
    });
  }
}

export const deleteNonEvalucomRepos = internalMutation({
  args: {},
  returns: v.object({ reposScheduled: v.number() }),
  handler: async (ctx) => {
    const allRepos = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const targets = allRepos.filter(
      (r) =>
        r.owner !== "evalucom" && !(r.owner === "vvedantb" && r.name === "eva"),
    );

    console.log(
      `[cleanup] Scheduling deletion for ${targets.length} non-evalucom repos`,
    );
    await scheduleRepoDeletions(ctx, targets);

    return { reposScheduled: targets.length };
  },
});

export const deleteEvalucomRepos = internalMutation({
  args: {},
  returns: v.object({ reposScheduled: v.number() }),
  handler: async (ctx) => {
    const allRepos = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const targets = allRepos.filter(
      (r) =>
        r.owner === "evalucom" || (r.owner === "vvedantb" && r.name === "eva"),
    );

    console.log(
      `[cleanup] Scheduling deletion for ${targets.length} evalucom repos`,
    );
    await scheduleRepoDeletions(ctx, targets);

    return { reposScheduled: targets.length };
  },
});
