import { afterEach, describe, expect, mock, spyOn, test, vi } from "bun:test";
import type { LeaseTerminalReason } from "../runtime/turnLease.js";
import { freshModules } from "./freshModules";

const realClient = { ...(await import("../http/convexClient.js")) };
mock.module("../http/convexClient.js", () => ({
  ...realClient,
  callStreamingHeartbeat: async () => null,
}));

const persistTurnWork = mock();
mock.module("../runtime/turnPersist.js", () => ({ persistTurnWork }));

afterEach(() => {
  vi.useRealTimers();
  mock.restore();
  persistTurnWork.mockReset();
  freshModules();
});

test("a turn on another server is stopped there before the exit", async () => {
  freshModules();
  const { abortRemoteTurn, holdRemoteTurn } =
    await import("../runtime/remoteTurn.js");
  const abort = mock(async () => {});
  const release = holdRemoteTurn(abort);
  await abortRemoteTurn();
  await abortRemoteTurn();
  expect(abort).toHaveBeenCalledTimes(1);
  release();

  holdRemoteTurn(abort)();
  await abortRemoteTurn();
  expect(abort).toHaveBeenCalledTimes(1);
});

describe("a terminal lease at finalize", () => {
  async function finalizeUnder(reason: LeaseTerminalReason) {
    freshModules();
    vi.useFakeTimers();
    const { beginTurnOwnership, noteHeartbeatResponse } =
      await import("../runtime/turnLease.js");
    const { setFinalizingState } = await import("../runtime/heartbeats.js");
    const lease = { turnId: "turn-1", leaseGeneration: 1 };
    beginTurnOwnership("claim", lease);
    noteHeartbeatResponse({ lease: { status: "terminal", reason } }, lease);
    const exit = spyOn(process, "exit").mockImplementation(
      mock<typeof process.exit>(),
    );
    expect(await setFinalizingState()).toBe(true);
    expect(exit).not.toHaveBeenCalled();
    vi.runAllTimers();
    vi.useRealTimers();
    await Bun.sleep(0);
    expect(exit).toHaveBeenCalledWith(0);
    return { persistTurnWork };
  }

  test.each<LeaseTerminalReason>(["closed", "timeout", "cancelled"])(
    "saves the turn's work, then exits: %s",
    async (reason) => {
      const { persistTurnWork } = await finalizeUnder(reason);
      expect(persistTurnWork).toHaveBeenCalledTimes(1);
    },
  );

  test("exits without touching the worktree once superseded", async () => {
    const { persistTurnWork } = await finalizeUnder("superseded");
    expect(persistTurnWork).not.toHaveBeenCalled();
  });
});
