import { afterEach, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import type { JsonObject, JsonValue } from "../types.js";

const realConfig = { ...(await import("../config.js")) };
mock.module("../config.js", () => ({
  ...realConfig,
  CLAIM_MUTATION: "sessionWorkflow:claimPendingTurn",
}));

const claims: {
  args: JsonObject;
  reply: (value: JsonValue) => void;
  lose: () => void;
}[] = [];
const realClient = { ...(await import("../http/convexClient.js")) };
mock.module("../http/convexClient.js", () => ({
  ...realClient,
  callConvexWithRetry: (_type: string, _path: string, args: JsonObject) =>
    new Promise<JsonValue>((resolve, reject) => {
      claims.push({
        args,
        reply: resolve,
        lose: () => reject(new Error("timeout")),
      });
    }),
}));

let hasActiveWork = (): boolean => false;
const realProcess = { ...(await import("../runtime/daemonProcess.js")) };
mock.module("../runtime/daemonProcess.js", () => ({
  ...realProcess,
  bootWarmDaemon: async (params: { hasActiveWork: () => boolean }) => {
    hasActiveWork = params.hasActiveWork;
  },
}));

const { runCursorDaemon } = await import("../providers/cursorSdkDaemon.js");
const EMPTY_CLAIM = { prompt: null, turnLifecycle: "legacy" };

async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 200 && !done(); tries += 1) {
    await Bun.sleep(10);
  }
  expect(done()).toBe(true);
}

afterEach(() => {
  setSystemTime();
});

test("a daemon stays up while its claim is in flight and repeats a lost claim", async () => {
  const exit = spyOn(process, "exit").mockImplementation(() => {
    throw new Error("exit");
  });
  const daemon = runCursorDaemon().catch(() => {});
  await until(() => claims.length === 1);
  expect(hasActiveWork()).toBe(true);

  setSystemTime(Date.now() + 46 * 60 * 1000);
  await Bun.sleep(200);
  expect(exit).not.toHaveBeenCalled();

  setSystemTime();
  claims[0]?.lose();
  await until(() => claims.length === 2);
  claims[1]?.reply(EMPTY_CLAIM);
  await until(() => claims.length === 3);
  const [first, second, third] = claims.map((claim) => claim.args.claimId);
  expect(first).toBeString();
  expect(second).toBe(first);
  expect(third).not.toBe(first);

  claims[2]?.reply(EMPTY_CLAIM);
  setSystemTime(Date.now() + 46 * 60 * 1000);
  await until(() => {
    for (const claim of claims) claim.reply(EMPTY_CLAIM);
    return exit.mock.calls.length > 0;
  });
  await daemon;
  exit.mockRestore();
});
