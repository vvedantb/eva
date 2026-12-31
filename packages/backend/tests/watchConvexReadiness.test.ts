import { convexTest } from "convex-test";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  test,
} from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import * as RuntimeHelpers from "../convex/_sandbox_runtime/helpers";
import * as Async from "../convex/_shared/async";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const SANDBOX_ID = "sbx_1";
const START = Date.UTC(2026, 11, 24);

const PREPARING = "- Preparing Convex functions...\n\n";
const SCHEMA_FAILED =
  '\u2716 Schema validation failed.\n\u001b[31mDocument with ID "x" in table "docs" does not match the schema: Object contains extra field `old` that is not in the validator.\u001b[39m\n';
const AUTH_ENV_FAILED =
  "\u2716 Environment variable \u001b[1mISSUER\u001b[22m is used in auth config file but its value was not set.\nGo set it in the dashboard or using `npx convex env set`\n";
const READY = "\u2714 20:15:02 Convex functions ready! (9.4s)\n";

interface LogEvent {
  at: number;
  log: number;
  text: string;
}

const world: {
  active: boolean;
  dir: string;
  events: LogEvent[];
  probes: number;
  onTick: (seconds: number) => Promise<void>;
} = { active: false, dir: "", events: [], probes: 0, onTick: async () => {} };

const elapsedSeconds = () => (Date.now() - START) / 1000;

function flushLogs(): void {
  const due = world.events.filter((event) => event.at <= elapsedSeconds());
  world.events = world.events.filter((event) => !due.includes(event));
  for (const event of due) {
    appendFileSync(path.join(world.dir, `bg-${event.log}.log`), event.text);
  }
}

const realAsync = { ...Async };
mock.module("../convex/_shared/async", () => ({
  ...realAsync,
  sleep: async (ms: number) => {
    if (!world.active) return await realAsync.sleep(ms);
    setSystemTime(new Date(Date.now() + ms));
    flushLogs();
    await world.onTick(elapsedSeconds());
  },
}));
const realHelpers = { ...RuntimeHelpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...realHelpers,
  getSandboxHandle: async (
    ...args: Parameters<typeof realHelpers.getSandboxHandle>
  ) =>
    world.active ? { id: SANDBOX_ID } : await realHelpers.getSandboxHandle(...args),
  execHandle: async (...args: Parameters<typeof realHelpers.execHandle>) => {
    if (!world.active) return await realHelpers.execHandle(...args);
    world.probes += 1;
    const command = args[1].replaceAll("/tmp/bg-", `${world.dir}/bg-`);
    const run = Bun.spawnSync(["bash", "-c", command]);
    if (!run.success) throw new Error(run.stderr.toString());
    return run.stdout.toString();
  },
}));

await import("../convex/sandbox");

beforeEach(() => {
  world.active = true;
  world.dir = mkdtempSync(path.join(tmpdir(), "convex-readiness-"));
  world.probes = 0;
  world.onTick = async () => {};
  setSystemTime(new Date(START));
});
afterEach(() => {
  world.active = false;
  setSystemTime();
  rmSync(world.dir, { recursive: true, force: true });
});

async function watch(
  events: LogEvent[],
  options: {
    commands?: string[];
    servicesDoneAt?: number;
    preview?: boolean;
  } = {},
) {
  const commands = options.commands ?? ["npx convex dev"];
  const t = convexTest(schema, modules);
  const { repoId, sessionId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      backgroundCommands: commands,
    });
    const previewOf = options.preview
      ? await ctx.db.insert("projects", {
          repoId,
          userId,
          title: "Preview",
          rawInput: "",
        })
      : undefined;
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Session",
      status: "active",
      sandboxId: SANDBOX_ID,
      previewOf,
      ...(options.servicesDoneAt === undefined
        ? {}
        : { sandboxServicesPending: true }),
    });
    return { repoId, sessionId };
  });
  commands.forEach((_, i) => writeFileSync(`${world.dir}/bg-${i}.log`, ""));
  world.events = events;
  flushLogs();
  world.onTick = async (seconds) => {
    if (options.servicesDoneAt === undefined || seconds < options.servicesDoneAt)
      return;
    await t.run((ctx) =>
      ctx.db.patch(sessionId, { sandboxServicesPending: undefined }),
    );
  };
  await t.action(internal.sandbox.watchConvexReadiness, {
    sandboxId: SANDBOX_ID,
    repoId,
    convexIndexes: commands.map((_, i) => i),
    sessionId,
  });
  const alerts = await t.run((ctx) => ctx.db.query("messages").collect());
  return {
    warnings: alerts.map((alert) => alert.errorDetail ?? ""),
    seconds: elapsedSeconds(),
    probes: world.probes,
  };
}

const line = (at: number, text: string, log = 0): LogEvent => ({ at, log, text });

describe("watchConvexReadiness", () => {
  test.each([
    ["schema", SCHEMA_FAILED],
    ["auth env", AUTH_ENV_FAILED],
  ])("warns at the next poll after a failed push (%s)", async (_, failure) => {
    const run = await watch([line(0, PREPARING), line(21, failure)]);
    expect(run.seconds).toBe(25);
    expect(run.warnings).toHaveLength(1);
    expect(run.warnings[0]).toStartWith("Convex functions failed to push.");
    expect(run.warnings[0]).toContain(failure.trim());
  });

  test("does not warn when a retry lands within one poll", async () => {
    const run = await watch([
      line(0, PREPARING),
      line(11, SCHEMA_FAILED + PREPARING + READY),
    ]);
    expect(run).toMatchObject({ warnings: [], seconds: 15 });
  });

  test("waits while a retry is running", async () => {
    const run = await watch([
      line(0, PREPARING),
      line(11, SCHEMA_FAILED + PREPARING),
      line(45, READY),
    ]);
    expect(run).toMatchObject({ warnings: [], seconds: 45 });
  });

  test("waits for startup commands, which can fix the push", async () => {
    const run = await watch(
      [
        line(0, PREPARING),
        line(5, AUTH_ENV_FAILED),
        line(38, PREPARING),
        line(55, READY),
      ],
      { servicesDoneAt: 40 },
    );
    expect(run).toMatchObject({ warnings: [], seconds: 55 });
  });

  test("warns once startup commands end without fixing the push", async () => {
    const run = await watch([line(0, PREPARING), line(5, SCHEMA_FAILED)], {
      servicesDoneAt: 40,
    });
    expect(run.warnings).toHaveLength(1);
    expect(run.seconds).toBe(40);
  });

  test("a preview keeps the full wait, its sync commands can fix the push", async () => {
    const run = await watch(
      [
        line(0, PREPARING),
        line(5, SCHEMA_FAILED),
        line(70, PREPARING + READY),
      ],
      { preview: true },
    );
    expect(run).toMatchObject({ warnings: [], seconds: 70 });
  });

  test("one failed command warns although the other is ready", async () => {
    const run = await watch(
      [line(3, PREPARING + READY, 0), line(12, PREPARING + SCHEMA_FAILED, 1)],
      { commands: ["npx convex dev", "cd b && npx convex dev"] },
    );
    expect(run.warnings).toHaveLength(1);
    expect(run.seconds).toBe(15);
  });

  test("keeps the time limit for a log with no known failure", async () => {
    const run = await watch([line(0, PREPARING)]);
    expect(run.seconds).toBe(360);
    expect(run.warnings[0]).toStartWith("Convex dev was not ready after 360 seconds.");
  });
});
