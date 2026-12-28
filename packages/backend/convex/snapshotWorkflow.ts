import type { WorkflowCtx } from "@convex-dev/workflow";
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import { workflow } from "./workflowManager";
import {
  isTerminalSnapshotState,
  type SnapshotState,
} from "./_sandbox_runtime/snapshotStates";
import { errorMessage } from "@vvedantb/server";

const SEED_RUN_POLL_DELAY_MS = 20_000;
const MAX_SEED_RUN_POLLS = 150;

const SEED_SNAPSHOT_POLL_DELAY_MS = 15_000;
const MAX_SEED_SNAPSHOT_POLLS = 240;

function formatPollElapsed(pollAttempt: number): string {
  const totalSeconds = Math.round(
    (pollAttempt * SEED_RUN_POLL_DELAY_MS) / 1000,
  );
  if (totalSeconds < 90) return `${totalSeconds}s`;
  return `${Math.round(totalSeconds / 60)}m`;
}

const pollTarget = v.union(
  v.object({
    kind: v.literal("seed"),
    buildId: v.id("snapshotBuilds"),
    label: v.union(v.literal("base image"), v.literal("seed")),
    repoId: v.id("githubRepos"),
    sandboxId: v.string(),
  }),
  v.object({
    kind: v.literal("snapshot"),
    repoId: v.id("githubRepos"),
    seededName: v.string(),
  }),
);

const batch = v.object({
  target: pollTarget,
  first: v.number(),
  last: v.number(),
  lastStage: v.union(v.string(), v.null()),
});

const progress = v.object({
  state: v.string(),
  lastStage: v.union(v.string(), v.null()),
});

async function pollBatch(
  step: WorkflowCtx,
  { target, first, last, lastStage }: Infer<typeof batch>,
): Promise<Infer<typeof progress>> {
  const { repoId } = target;
  if (target.kind === "snapshot") {
    let state: SnapshotState = "pending";
    for (let attempt = first; attempt <= last; attempt++) {
      state = await step.runAction(
        internal.snapshotActions.pollSeededSnapshotState,
        { repoId, seededName: target.seededName },
        { runAfter: attempt === 1 ? 10_000 : SEED_SNAPSHOT_POLL_DELAY_MS },
      );
      if (isTerminalSnapshotState(state)) break;
    }
    return { state, lastStage: null };
  }

  let state = "running";
  for (let attempt = first; attempt <= last; attempt++) {
    const poll = await step.runAction(
      internal.snapshotActions.pollSeedRun,
      { sandboxId: target.sandboxId, repoId },
      { runAfter: SEED_RUN_POLL_DELAY_MS },
    );
    state = poll.state;
    if (poll.stage !== null && poll.stage !== lastStage) {
      lastStage = poll.stage;
      await step.runMutation(internal.repoSnapshots.appendLogs, {
        buildId: target.buildId,
        chunk: `[${target.label}] stage: ${lastStage} (~${formatPollElapsed(attempt)} in)\n`,
      }, { inline: true });
    }
    if (state !== "running") break;
  }
  return { state, lastStage };
}

export const pollSnapshotBatch = workflow.define({
  args: batch.fields,
  returns: progress,
  handler: pollBatch,
});

/** Each delayed step replays its workflow's journal. Keep short waits in the parent
 * and give long waits bounded journals. Existing builds replay their original steps. */
async function waitForCompletion(
  step: WorkflowCtx,
  target: Infer<typeof pollTarget>,
  batchSize: number | undefined,
): Promise<string> {
  const max = target.kind === "seed" ? MAX_SEED_RUN_POLLS : MAX_SEED_SNAPSHOT_POLLS;
  const waiting = target.kind === "seed" ? "running" : "pending";
  let last = batchSize ? 1 : max;
  let result = await pollBatch(step, { target, first: 1, last, lastStage: null });
  while (batchSize && last < max && result.state === waiting) {
    const first = last + 1;
    last = Math.min(max, last + batchSize);
    result = await step.runWorkflow(internal.snapshotWorkflow.pollSnapshotBatch, {
      target, first, last, lastStage: result.lastStage,
    });
  }
  return result.state;
}

export const snapshotBuildWorkflow = workflow.define({
  args: {
    buildId: v.id("snapshotBuilds"),
    repoSnapshotId: v.id("repoSnapshots"),
    appRepoId: v.optional(v.id("githubRepos")),
    forceImageRebuild: v.optional(v.boolean()),
    fencedPublication: v.optional(v.boolean()),
    pollBatchSize: v.optional(v.number()),
  },
  handler: async (step, args) => {
    const ownership = args.fencedPublication ? { buildId: args.buildId } : {};
    const snapshotOwner = await step.runQuery(
      internal.repoSnapshots.getRepoSnapshotInternal,
      { repoSnapshotId: args.repoSnapshotId },
      { inline: true },
    );
    if (snapshotOwner) {
      await step.runAction(internal._evaConfig.sync.syncEvaConfig, {
        repoId: snapshotOwner.repoId,
      });
    }

    const config = await step.runQuery(
      internal.repoSnapshots.getRepoSnapshotInternal,
      { repoSnapshotId: args.repoSnapshotId },
      { inline: true },
    );
    if (!config) {
      await step.runMutation(internal.repoSnapshots.completeBuild, {
        buildId: args.buildId,
        status: "error",
        logs: "",
        error: "Snapshot config not found",
      }, { inline: true });
      return;
    }
    const appRepoId = args.appRepoId ?? config.repoId;
    const rejectPublication = async (
      snapshotName: string,
      discard: boolean,
    ) => {
      if (discard) {
        await step.runAction(internal.snapshotActions.deleteSeededSnapshot, {
          snapshotName,
          repoId: appRepoId,
        });
      }
      await step.runMutation(internal.repoSnapshots.completeBuild, {
        buildId: args.buildId,
        status: "error",
        logs: "",
        error: "Snapshot build no longer owns publication. Start a new build.",
      }, { inline: true });
    };
    const repo = await step.runQuery(internal.repoSnapshots.getRepo, {
      repoId: appRepoId,
    }, { inline: true });
    if (!repo) {
      await step.runMutation(internal.repoSnapshots.completeBuild, {
        buildId: args.buildId,
        status: "error",
        logs: "",
        error: "GitHub repo not found",
      }, { inline: true });
      return;
    }
    const branch = config.branch;

    const hasStopCommands = (repo.stopCommands?.length ?? 0) > 0;
    const imageOnlyBuild = !hasStopCommands && args.forceImageRebuild !== true;
    const rebuildBaseImage = args.forceImageRebuild === true || imageOnlyBuild;
    if (imageOnlyBuild) {
      await step.runMutation(internal.repoSnapshots.appendLogs, {
        buildId: args.buildId,
        chunk:
          "No Stop Commands configured on this app (add them to enable seeded snapshots). Rebuilding base Image snapshot only.\n",
      }, { inline: true });
    }

    let rebuiltBaseSnapshotId: string | undefined;
    if (rebuildBaseImage) {
      const baseSnapshotLabel = `base-${config.repoId}`;
      let prepSandboxId: string | null = null;

      await step.runMutation(internal.repoSnapshots.appendLogs, {
        buildId: args.buildId,
        chunk:
          "Base image build: fresh sandbox → toolchain + pnpm install + build commands → snap_* capture...\n",
      }, { inline: true });

      try {
        const created = await step.runAction(
          internal.snapshotActions.createSeedPrepSandbox,
          { repoId: appRepoId, buildId: args.buildId },
          { retry: { maxAttempts: 4, initialBackoffMs: 15000, base: 2 } },
        );
        if (!created.ok) {
          await step.runMutation(internal.repoSnapshots.completeBuild, {
            buildId: args.buildId,
            status: "error",
            logs: "",
            error: created.error,
          }, { inline: true });
          return;
        }
        prepSandboxId = created.sandboxId;

        await step.runAction(
          internal.sandbox.fetchBaseBranch,
          {
            sandboxId: prepSandboxId,
            installationId: repo.installationId,
            repoOwner: repo.owner,
            repoName: repo.name,
            baseBranch: branch,
            repoId: appRepoId,
          },
          { retry: { maxAttempts: 3, initialBackoffMs: 10000, base: 2 } },
        );

        await step.runAction(
          internal.snapshotActions.launchSeedRun,
          {
            sandboxId: prepSandboxId,
            repoId: appRepoId,
            branch,
            buildCommands: config.buildCommands ?? [],
            seedCommands: config.seedCommands ?? [],
          },
          { retry: { maxAttempts: 3, initialBackoffMs: 10000, base: 2 } },
        );

        const seedState = await waitForCompletion(step, {
          kind: "seed", label: "base image", buildId: args.buildId, repoId: appRepoId, sandboxId: prepSandboxId,
        }, args.pollBatchSize);
        if (seedState !== "done") {
          const diagnostics = await step.runAction(
            internal.snapshotActions.fetchSeedDiagnostics,
            { sandboxId: prepSandboxId, repoId: appRepoId },
          );
          await step.runMutation(internal.repoSnapshots.appendLogs, {
            buildId: args.buildId,
            chunk: `[base image] prep FAILED (${seedState}) — diagnostics:\n${diagnostics}\n`,
          }, { inline: true });
          await step.runAction(internal.snapshotActions.deleteSeedPrepSandbox, {
            sandboxId: prepSandboxId,
            repoId: appRepoId,
          });
          prepSandboxId = null;
          await step.runMutation(internal.repoSnapshots.completeBuild, {
            buildId: args.buildId,
            status: "error",
            logs: "",
            error: `Base image prep did not complete (state: ${seedState}) — see logs for diagnostics`,
          }, { inline: true });
          return;
        }

        await step.runMutation(internal.repoSnapshots.appendLogs, {
          buildId: args.buildId,
          chunk:
            "[base image] prep complete; capturing the sandbox filesystem into a snapshot (usually ~6m)...\n",
        }, { inline: true });
        const { snapshotId: effectiveBaseId, contents } = await step.runAction(
          internal.snapshotActions.triggerSeededSnapshot,
          {
            repoId: appRepoId,
            sandboxId: prepSandboxId,
            seededName: baseSnapshotLabel,
          },
        );

        const snapState = await waitForCompletion(step, {
          kind: "snapshot", repoId: appRepoId, seededName: effectiveBaseId,
        }, args.pollBatchSize);
        if (snapState !== "ready") {
          await step.runAction(internal.snapshotActions.deleteSeedPrepSandbox, {
            sandboxId: prepSandboxId,
            repoId: appRepoId,
          });
          prepSandboxId = null;
          await step.runAction(internal.snapshotActions.deleteSeededSnapshot, {
            snapshotName: effectiveBaseId,
            repoId: appRepoId,
          });
          await step.runMutation(internal.repoSnapshots.completeBuild, {
            buildId: args.buildId,
            status: "error",
            logs: "",
            error: `Base image did not reach active (last state: ${snapState})`,
          }, { inline: true });
          return;
        }

        await step.runAction(internal.snapshotActions.deleteSeedPrepSandbox, {
          sandboxId: prepSandboxId,
          repoId: appRepoId,
          preserveSnapshotId: effectiveBaseId,
        });
        prepSandboxId = null;

        const publication = await step.runMutation(
          internal.repoSnapshots.setBaseSnapshotId,
          {
            ...ownership,
            repoSnapshotId: args.repoSnapshotId,
            baseSnapshotId: effectiveBaseId,
            ...(hasStopCommands ? {} : { contents }),
          },
        );
        if (publication?.kind === "rejected") {
          await rejectPublication(effectiveBaseId, publication.discard);
          return;
        }
        const previousBaseSnapshotId = publication
          ? publication.previous
          : config.baseSnapshotId;
        rebuiltBaseSnapshotId = effectiveBaseId;

        if (
          previousBaseSnapshotId &&
          previousBaseSnapshotId !== effectiveBaseId
        ) {
          try {
            await step.runAction(
              internal.snapshotActions.deleteSeededSnapshot,
              {
                snapshotName: previousBaseSnapshotId,
                repoId: appRepoId,
              },
            );
          } catch (e) {
            console.error(
              `[snapshot] failed to delete previous base snapshot ${previousBaseSnapshotId}: ${errorMessage(
                e,
              )}`,
            );
          }
        }

        if (hasStopCommands) {
          await step.runMutation(internal.repoSnapshots.appendLogs, {
            buildId: args.buildId,
            chunk: `Base image ${effectiveBaseId} built successfully; seeding next.\n`,
          }, { inline: true });
        } else {
          await step.runMutation(internal.repoSnapshots.completeBuild, {
            buildId: args.buildId,
            status: "success",
            logs: `Base image ${effectiveBaseId} built successfully.\n`,
          }, { inline: true });
        }
      } catch (e) {
        if (prepSandboxId) {
          await step.runAction(internal.snapshotActions.deleteSeedPrepSandbox, {
            sandboxId: prepSandboxId,
            repoId: appRepoId,
          });
        }
        await step.runMutation(internal.repoSnapshots.completeBuild, {
          buildId: args.buildId,
          status: "error",
          logs: "",
          error:
            e instanceof Error
              ? e.message
              : "Base image build failed unexpectedly",
        }, { inline: true });
        return;
      }
    } else {
      await step.runMutation(internal.repoSnapshots.appendLogs, {
        buildId: args.buildId,
        chunk: `Seeding snapshot: building fresh sandbox with toolchain + deps + seed commands (branch: ${branch}).\n`,
      }, { inline: true });
    }

    if (!hasStopCommands) return;

    const seededName = `seeded-${appRepoId}`;
    let prepSandboxId: string | null = null;

    const failBuild = async (error: string): Promise<void> => {
      await step.runMutation(internal.repoSnapshots.recordSeededApp, {
        buildId: args.buildId,
        repoId: appRepoId,
        status: "fallback",
        seededSnapshotName: null,
      }, { inline: true });
      await step.runMutation(internal.repoSnapshots.completeBuild, {
        buildId: args.buildId,
        status: "error",
        logs: "",
        error,
      }, { inline: true });
    };

    try {
      await step.runMutation(internal.repoSnapshots.recordSeededApp, {
        buildId: args.buildId,
        repoId: appRepoId,
        status: "running",
        seededSnapshotName: null,
      }, { inline: true });

      const seedImageSnapshot = rebuiltBaseSnapshotId ?? config.baseSnapshotId;
      const created = await step.runAction(
        internal.snapshotActions.createSeedPrepSandbox,
        {
          repoId: appRepoId,
          buildId: args.buildId,
          imageSnapshot: seedImageSnapshot,
        },
        { retry: { maxAttempts: 4, initialBackoffMs: 15000, base: 2 } },
      );
      if (!created.ok) {
        await failBuild(created.error);
        return;
      }
      prepSandboxId = created.sandboxId;

      await step.runAction(
        internal.sandbox.fetchBaseBranch,
        {
          sandboxId: prepSandboxId,
          installationId: repo.installationId,
          repoOwner: repo.owner,
          repoName: repo.name,
          baseBranch: branch,
          repoId: appRepoId,
        },
        { retry: { maxAttempts: 3, initialBackoffMs: 10000, base: 2 } },
      );

      const seededFingerprint = await step.runQuery(
        internal.repoSnapshots.getCurrentSeedFingerprint,
        { repoId: appRepoId },
        { inline: true },
      );

      await step.runAction(
        internal.snapshotActions.launchSeedRun,
        {
          sandboxId: prepSandboxId,
          repoId: appRepoId,
          branch,
          buildCommands: config.buildCommands ?? [],
          seedCommands: config.seedCommands ?? [],
        },
        { retry: { maxAttempts: 3, initialBackoffMs: 10000, base: 2 } },
      );

      const seedState = await waitForCompletion(step, {
        kind: "seed", label: "seed", buildId: args.buildId, repoId: appRepoId, sandboxId: prepSandboxId,
      }, args.pollBatchSize);
      if (seedState !== "done") {
        const diagnostics = await step.runAction(
          internal.snapshotActions.fetchSeedDiagnostics,
          { sandboxId: prepSandboxId, repoId: appRepoId },
        );
        await step.runMutation(internal.repoSnapshots.appendLogs, {
          buildId: args.buildId,
          chunk: `[seed ${appRepoId}] FAILED (${seedState}) — diagnostics:\n${diagnostics}\n`,
        }, { inline: true });
        await step.runAction(internal.snapshotActions.deleteSeedPrepSandbox, {
          sandboxId: prepSandboxId,
          repoId: appRepoId,
        });
        prepSandboxId = null;
        await failBuild(
          `Seed run did not complete (state: ${seedState}) — see logs for diagnostics`,
        );
        return;
      }

      await step.runMutation(internal.repoSnapshots.appendLogs, {
        buildId: args.buildId,
        chunk:
          "[seed] seed run complete; capturing the sandbox filesystem into a snapshot (usually ~6m)...\n",
      }, { inline: true });
      const { snapshotId: effectiveSeededName, contents } = await step.runAction(
        internal.snapshotActions.triggerSeededSnapshot,
        { repoId: appRepoId, sandboxId: prepSandboxId, seededName },
      );

      const snapState = await waitForCompletion(step, {
        kind: "snapshot", repoId: appRepoId, seededName: effectiveSeededName,
      }, args.pollBatchSize);
      if (snapState !== "ready") {
        await step.runAction(internal.snapshotActions.deleteSeedPrepSandbox, {
          sandboxId: prepSandboxId,
          repoId: appRepoId,
        });
        prepSandboxId = null;
        await step.runAction(internal.snapshotActions.deleteSeededSnapshot, {
          snapshotName: effectiveSeededName,
          repoId: appRepoId,
        });
        await failBuild(
          `Seeded snapshot did not reach active (last state: ${snapState})`,
        );
        return;
      }

      await step.runAction(internal.snapshotActions.deleteSeedPrepSandbox, {
        sandboxId: prepSandboxId,
        repoId: appRepoId,
        preserveSnapshotId: effectiveSeededName,
      });
      prepSandboxId = null;

      const publication = await step.runMutation(
        internal.repoSnapshots.setSeededSnapshotName,
        {
          ...ownership,
          repoId: appRepoId,
          seededSnapshotName: effectiveSeededName,
          ...(seededFingerprint !== null ? { seededFingerprint } : {}),
          contents,
        },
      );
      if (publication?.kind === "rejected") {
        await rejectPublication(effectiveSeededName, publication.discard);
        return;
      }
      const previousSeededSnapshotName = publication
        ? publication.previous
        : repo.seededSnapshotName;
      await step.runMutation(internal.repoSnapshots.recordSeededApp, {
        buildId: args.buildId,
        repoId: appRepoId,
        status: "seeded",
        seededSnapshotName: effectiveSeededName,
      }, { inline: true });

      await step.runMutation(internal.repoSnapshots.completeBuild, {
        buildId: args.buildId,
        status: "success",
        logs: `Seeded snapshot ${effectiveSeededName} built for this app.\n`,
      }, { inline: true });

      try {
        const groupIdsToRebuild = await step.runQuery(
          internal.repoGroups.listGroupsByPrimaryRepo,
          { primaryRepoId: appRepoId },
          { inline: true },
        );
        for (const groupId of groupIdsToRebuild) {
          await step.runMutation(internal.repoGroups.scheduleGroupRebuild, {
            groupId,
          });
        }
      } catch (e) {
        console.error(
          `[snapshot] failed to schedule repo group rebuilds for repo ${appRepoId}: ${errorMessage(
            e,
          )}`,
        );
      }

      if (
        previousSeededSnapshotName &&
        previousSeededSnapshotName !== effectiveSeededName
      ) {
        try {
          await step.runAction(internal.snapshotActions.deleteSeededSnapshot, {
            snapshotName: previousSeededSnapshotName,
            repoId: appRepoId,
          });
        } catch (e) {
          console.error(
            `[snapshot] failed to delete previous seeded snapshot ${previousSeededSnapshotName}: ${errorMessage(
              e,
            )}`,
          );
        }
      }
    } catch (e) {
      console.error(
        `[snapshot] single seeded build failed: ${errorMessage(e)}`,
      );
      if (prepSandboxId) {
        await step.runAction(internal.snapshotActions.deleteSeedPrepSandbox, {
          sandboxId: prepSandboxId,
          repoId: appRepoId,
        });
      }
      await failBuild(errorMessage(e));
    }
  },
});
