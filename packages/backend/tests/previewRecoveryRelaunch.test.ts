import { convexTest } from "convex-test";
import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import * as Helpers from "../convex/_sandbox_runtime/helpers";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";

const SANDBOX_ID = "sbx-preview-relaunch";
const LISTEN_PORT = 13000;

const sandbox = { listening: false, launches: 0, publicPort: "free", started: new Array<string>() };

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
      if (cmd.includes(":3000 ") && cmd.includes("echo busy")) {
        return { output: sandbox.publicPort, exitCode: 0 };
      }
      if (cmd.startsWith("tmux send-keys")) {
        sandbox.launches++;
        sandbox.started.push("app");
        sandbox.listening = true;
      }
      if (cmd.includes("tmux has-session")) {
        return { output: "yes", exitCode: 0 };
      }
      return { output: "", exitCode: 0 };
    },
    execDetached: async (cmd: string) => {
      if (cmd.includes(`EVA_PREVIEW_TARGET_PORT=${LISTEN_PORT} EVA_PREVIEW_PROXY_PORT=3000`)) {
        sandbox.started.push("login guard");
      }
    },
    writeFile: async () => {},
  }),
}));

beforeEach(() => {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  stubEnv("PREVIEW_GRANT_PRIVATE_KEY", JSON.stringify(privateKey.export({ format: "jwk" })));
  stubEnv("WEB_APP_URL", "https://eva.test");
  Object.assign(sandbox, { listening: false, launches: 0, publicPort: "free", started: [] });
});

afterEach(unstubAllEnvs);

async function chatWithApp(t: ReturnType<typeof convexTest>, devPort: number) {
  return await t.run(async (ctx) => {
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
      devPort,
      devCommand: "pnpm dev",
    });
    return repoId;
  });
}

async function openPreview(
  t: ReturnType<typeof convexTest>,
  repoId: Id<"githubRepos">,
  expectedPort = LISTEN_PORT,
) {
  await t.action(internal.sandbox.ensureSessionPreviewServices, {
    sandboxId: SANDBOX_ID,
    repoId,
    expectedPort,
  });
}

test("opening the Preview relaunches a dev server that died after a resume", async () => {
  const t = convexTest(schema, modules);
  const repoId = await chatWithApp(t, 3000);
  await openPreview(t, repoId);
  expect(sandbox.launches).toBe(1);
  expect(sandbox.listening).toBe(true);
  await openPreview(t, repoId);
  expect(sandbox.launches).toBe(1);
  sandbox.listening = false;
  await openPreview(t, repoId);
  expect(sandbox.launches).toBe(2);
  expect(sandbox.listening).toBe(true);
});

test("the login guard takes the public port before an app that wants it starts", async () => {
  const t = convexTest(schema, modules);
  await openPreview(t, await chatWithApp(t, 3000));
  expect(sandbox.started).toEqual(["login guard", "app"]);
});

test("an agent that finds the app running gets the login guard back when it is gone", async () => {
  const t = convexTest(schema, modules);
  const repoId = await chatWithApp(t, 3000);
  const start = () =>
    t.action(internal.mcp.chatSelfNodeActions.startDevServer, {
      repoId,
      sandboxId: SANDBOX_ID,
      ownerKey: "session-relaunch",
      devPort: 3000,
      devCommand: "pnpm dev",
      rootDirectory: "",
      restart: false,
    });
  Object.assign(sandbox, { listening: true });
  expect(await start()).toEqual({ started: true, listenPort: LISTEN_PORT, alreadyRunning: true });
  expect(sandbox.started).toEqual(["login guard"]);
  Object.assign(sandbox, { publicPort: "busy", started: [] });
  await start();
  expect(sandbox.started).toEqual([]);
});

test("an app on another port, or a program on the public port, is left alone", async () => {
  const onOtherPort = convexTest(schema, modules);
  await openPreview(onOtherPort, await chatWithApp(onOtherPort, 5173), 5173);
  expect(sandbox.started).toEqual(["app"]);

  Object.assign(sandbox, { publicPort: "busy", listening: false, started: [] });
  const t = convexTest(schema, modules);
  await openPreview(t, await chatWithApp(t, 3000));
  expect(sandbox.started).toEqual(["app"]);
});

test("the app starts without the guard when the guard cannot start", async () => {
  stubEnv("WEB_APP_URL", "");
  const t = convexTest(schema, modules);
  await openPreview(t, await chatWithApp(t, 3000));
  expect(sandbox.started).toEqual(["app"]);
});
