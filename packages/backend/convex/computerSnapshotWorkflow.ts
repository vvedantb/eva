import { v } from "convex/values";
import { errorMessage } from "@vvedantb/server";
import { internal } from "./_generated/api";
import { workflow } from "./workflowManager";

const POLL_DELAY_MS = 60_000;
const MAX_POLLS = 90;
const MAX_ERROR_LENGTH = 200;

const FAILED_STEPS: ReadonlyArray<[prefix: string, text: string]> = [
  ["install", "the packages did not install"],
  ["build-", "a build command failed"],
  ["convex-", "the local database did not start"],
  ["stop-", "a stop command failed"],
  ["git-reset", "the branch did not check out"],
];

function whyNotDone(state: string): string {
  if (state === "running") return `it took more than ${MAX_POLLS} minutes`;
  const step = state.replace("failed:", "");
  return FAILED_STEPS.find(([prefix]) => step.startsWith(prefix))?.[1] ?? "it stopped early";
}

function whatIsMissing(warning: string): string {
  if (warning.startsWith("startup")) return "a start command failed";
  return warning.startsWith("seed") ? "the sample data is missing" : "the local database is not up to date";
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
      const target = await step.runQuery(internal.computerSnapshots.buildTarget, { id });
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
      let run: { state: string; warning: string | null } = { state: "running", warning: null };
      for (let polls = 0; polls < MAX_POLLS && run.state === "running"; polls += 1) {
        run = await step.runAction(internal.snapshotActions.pollSeedRun, container, {
          runAfter: POLL_DELAY_MS,
        });
      }
      if (run.state !== "done") {
        const log = await step.runAction(internal.snapshotActions.fetchSeedDiagnostics, container);
        console.error(`[computers] snapshot ${id} ended as ${run.state}:\n${log}`);
        throw new Error(whyNotDone(run.state));
      }
      const { snapshotId: ref } = await step.runAction(
        internal.snapshotActions.triggerSeededSnapshot,
        { ...container, seededName: `computer-${repoId}` },
      );
      await step.runMutation(internal.computerSnapshots.publish, {
        id,
        ref,
        fingerprint,
        warning: run.warning === null ? undefined : whatIsMissing(run.warning),
      });
    } catch (error) {
      await step.runMutation(internal.computerSnapshots.fail, {
        id,
        error: errorMessage(error).slice(0, MAX_ERROR_LENGTH),
      });
    }
  },
});
