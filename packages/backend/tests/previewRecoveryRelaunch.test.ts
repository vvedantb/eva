import { convexTest } from "convex-test";
import { expect, mock, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import * as Helpers from "../convex/_sandbox_runtime/helpers";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";

const SANDBOX_ID = "sbx-preview-relaunch";
const LISTEN_PORT = 13000;

/**
 * A sandbox whose only state is "is the app port listening". The port probe
 * reads it; the tmux `send-keys` that runs the launch script sets it.
 */
const sandbox = { listening: false, launches: 0 };

const actualHelpers = { ...Helpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...actualHelpers,
  getSandboxHandle: async () => ({
    id: SANDBOX_ID,
    state: "running",
    exec: async (cmd: string) => {
      if (cmd.includes(`:${LISTEN_PORT} `) && cmd.includes("echo busy")) {
        return { output: sandbox.listening ? "busy" : "free", exitCode: 0 };
      }
      if (cmd.startsWith("tmux send-keys")) {
        sandbox.launches++;
        sandbox.listening = true;
      }
      if (cmd.includes("tmux has-session")) {
        return { output: "yes", exitCode: 0 };
      }
      return { output: "", exitCode: 0 };
    },
    writeFile: async () => {},
  }),
}));

async function openPreview(t: ReturnType<typeof convexTest>, repoId: Id<"githubRepos">) {
  await t.action(internal.sandbox.ensureSessionPreviewServices, {
    sandboxId: SANDBOX_ID,
    repoId,
    expectedPort: LISTEN_PORT,
  });
}

test("opening the Preview relaunches a dev server that died after a resume", async () => {
  const t = convexTest(schema, modules);
  const repoId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|relaunch" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "eva",
      name: "preview-relaunch-test",
      installationId: 1,
    });
    await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Preview relaunch",
      status: "active",
      sandboxId: SANDBOX_ID,
      devPort: 3000,
      devCommand: "pnpm dev",
    });
    return repoId;
  });

  // First open: nothing listens yet, so the server starts.
  await openPreview(t, repoId);
  expect(sandbox.launches).toBe(1);
  expect(sandbox.listening).toBe(true);

  // A further open while the server runs does nothing.
  await openPreview(t, repoId);
  expect(sandbox.launches).toBe(1);

  // The sandbox resumes: the filesystem is back, the process is gone.
  sandbox.listening = false;

  // Opening the Preview starts the server again.
  await openPreview(t, repoId);
  expect(sandbox.launches).toBe(2);
  expect(sandbox.listening).toBe(true);
});
