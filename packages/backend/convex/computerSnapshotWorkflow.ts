import { v } from "convex/values";
import { internal } from "./_generated/api";
import { computerSnapshotRef } from "./_sandbox/sandboxRef";
import { workflow } from "./workflowManager";

const POLL_DELAY_MS = 60_000;
const MAX_POLLS = 90;
const MAX_POLLS_AWAY = 10;
const MAX_ERROR_LENGTH = 200;
const LOG_PLACE = "the log is /tmp/seedrun.log in a new chat on this computer";

interface SeedRun {
  state: string;
  stage: string | null;
  warning: string | null;
}

const FAILED_STEPS: ReadonlyArray<[prefix: string, text: string]> = [
  ["install", "the packages did not install"],
  ["build-", "a build command failed"],
  ["convex-", "the local database did not start"],
  ["git-reset", "the branch did not check out"],
];

function whyNotDone(state: string): string {
  if (state === "away") return "the computer went away";
  if (state === "running") return `it took more than ${MAX_POLLS} minutes`;
  const step = state.replace("failed:", "");
  return FAILED_STEPS.find(([prefix]) => step.startsWith(prefix))?.[1] ?? "it stopped early";
}

function whatIsMissing(warning: string): string {
  if (warning.startsWith("startup")) return "a start command failed";
  if (warning.startsWith("stop")) return "a stop command failed";
  return warning.startsWith("seed") ? "the app's data is missing" : "the local database is not up to date";
}

function failureMarker({ state, warning }: SeedRun): string | null {
  if (state.startsWith("failed:")) return state.replace("failed:", "SEEDRUN-FAILED:");
  return state === "done" && warning !== null ? `SEEDRUN-WARN:${warning}` : null;
}

function textOf(error: Error): string {
  return error.message.replace(/^Uncaught (\w*Error: )?/, "").trim().slice(0, MAX_ERROR_LENGTH);
}

/**
 * Prepares one app on one computer: a container with the repo, its packages and
 * its local services, saved as an image on that computer. `computerSnapshots`
 * holds the state and deletes the container afterwards.
 */
export const computerSnapshotWorkflow = workflow.define({
  args: { id: v.id("computerSnapshots") },
  handler: async (step, { id }) => {
    try {
      const app = await step.runQuery(internal.computerSnapshots.buildTarget, { id });
      if (!app) return;
      await step.runAction(internal._evaConfig.sync.syncEvaConfig, { repoId: app.repoId });
      const target = await step.runQuery(internal.computerSnapshots.buildTarget, { id }, { inline: true });
      if (!target) return;
      const { repoId, branch, buildCommands, seedCommands, fingerprint } = target;
      const sandboxId = await step.runAction(internal.computerSnapshotsNode.createContainer, { id });
      const container = { sandboxId, repoId };
      await step.runAction(internal.snapshotActions.launchSeedRun, {
        ...container,
        branch,
        buildCommands,
        seedCommands,
        onComputer: true,
      });
      let run: SeedRun = { state: "running", stage: null, warning: null };
      let pollsAway = 0;
      for (let polls = 0; polls < MAX_POLLS && pollsAway < MAX_POLLS_AWAY; polls += 1) {
        run = await step.runAction(internal.snapshotActions.pollSeedRun, container, {
          runAfter: POLL_DELAY_MS,
        });
        if (run.state !== "running" && run.state !== "away") break;
        pollsAway = run.state === "away" ? pollsAway + 1 : 0;
      }
      const marker = failureMarker(run);
      const reason =
        marker === null
          ? null
          : await step.runAction(internal.snapshotActions.readSeedFailure, { ...container, marker });
      if (run.state !== "done") {
        console.error(`[computers] snapshot ${id} ended as ${run.state} at ${run.stage}`);
        await step.runMutation(internal.computerSnapshots.fail, {
          id,
          error: reason ? `${whyNotDone(run.state)}: ${reason}` : whyNotDone(run.state),
          tryAgain: run.state === "away",
        }, { inline: true });
        return;
      }
      const ref = computerSnapshotRef(sandboxId);
      await step.runMutation(internal.computerSnapshots.recordLeftover, {
        id,
        leftover: { kind: "snapshot", ref },
      }, { inline: true });
      const { contents } = await step.runAction(internal.snapshotActions.triggerSeededSnapshot, {
        ...container,
        seededName: ref,
      });
      await step.runMutation(internal.computerSnapshots.publish, {
        id,
        ref,
        fingerprint,
        contents,
        warning: run.warning === null ? undefined : `${whatIsMissing(run.warning)}: ${reason ?? LOG_PLACE}`,
      }, { inline: true });
    } catch (error) {
      await step.runMutation(internal.computerSnapshots.fail, {
        id,
        error: error instanceof Error ? textOf(error) : "it stopped early",
        tryAgain: true,
      }, { inline: true });
    }
  },
});
