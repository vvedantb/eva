import { describe, expect, test } from "bun:test";
import { ClaimGate } from "../runtime/claimGate.js";
import { DAEMON_CLAIM_POLL_TIMING } from "../runtime/daemonProcess.js";

const { quietBusyClaimMs, quietIdleClaimMs } = DAEMON_CLAIM_POLL_TIMING;
const idle = { busy: false, hasSteerAcks: false };

function quietGate(isConnected = () => true): ClaimGate {
  const gate = new ClaimGate(isConnected);
  gate.takeClaimSlot({ ...idle, now: 1_000_000 });
  gate.receive("quiet");
  return gate;
}

describe("ClaimGate.takeClaimSlot", () => {
  test("claims on every poll until the backend has answered", () => {
    const gate = new ClaimGate(() => true);
    expect(gate.takeClaimSlot({ ...idle, now: 1_000_000 })).toBe(true);
    expect(gate.takeClaimSlot({ ...idle, now: 1_000_050 })).toBe(true);
  });

  test("a quiet chat claims only at the safety interval, sooner mid-turn", () => {
    const start = 1_000_000;
    const gate = quietGate();
    expect(gate.takeClaimSlot({ ...idle, now: start + 50 })).toBe(false);
    expect(
      gate.takeClaimSlot({ ...idle, now: start + quietIdleClaimMs - 1 }),
    ).toBe(false);
    expect(
      gate.takeClaimSlot({ ...idle, now: start + quietIdleClaimMs }),
    ).toBe(true);
    expect(
      gate.takeClaimSlot({
        ...idle,
        busy: true,
        now: start + quietIdleClaimMs + quietBusyClaimMs,
      }),
    ).toBe(true);
  });

  test("claims again as soon as work is pending, the socket drops or the query fails", () => {
    const pending = quietGate();
    pending.receive("pending");
    expect(pending.takeClaimSlot({ ...idle, now: 1_000_050 })).toBe(true);

    let connected = true;
    const dropped = quietGate(() => connected);
    connected = false;
    expect(dropped.takeClaimSlot({ ...idle, now: 1_000_050 })).toBe(true);

    const failed = quietGate();
    failed.receive("unknown");
    expect(failed.takeClaimSlot({ ...idle, now: 1_000_050 })).toBe(true);
  });

  test("reports delivered steers without waiting for new work", () => {
    expect(
      quietGate().takeClaimSlot({
        busy: true,
        hasSteerAcks: true,
        now: 1_000_050,
      }),
    ).toBe(true);
  });
});

describe("ClaimGate.sleep", () => {
  const LONG_MS = 60_000;

  test("wakes when work arrives during the wait", async () => {
    const gate = quietGate();
    const waited = gate.sleep(LONG_MS);
    gate.receive("pending");
    await waited;
  });

  test("does not wait when work arrived during the claim before it", async () => {
    const gate = quietGate();
    gate.receive("pending");
    await gate.sleep(LONG_MS);
  });

  test("a quiet answer does not end the wait", async () => {
    const gate = quietGate();
    let woke = false;
    const waited = gate.sleep(20).then(() => {
      woke = true;
    });
    gate.receive("quiet");
    await Promise.resolve();
    expect(woke).toBe(false);
    await waited;
  });
});
