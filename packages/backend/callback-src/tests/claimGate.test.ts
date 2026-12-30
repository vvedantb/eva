import { describe, expect, setSystemTime, test } from "bun:test";
import { ClaimGate } from "../runtime/claimGate.js";

function quietGate(isConnected = () => true): ClaimGate {
  const gate = new ClaimGate(isConnected);
  gate.receive("quiet");
  return gate;
}

describe("ClaimGate.shouldClaim", () => {
  test("claims on every poll until the backend has answered", () => {
    const gate = new ClaimGate(() => true);
    expect(gate.shouldClaim()).toBe(true);
    expect(gate.shouldClaim()).toBe(true);
  });

  test("a live quiet subscription skips claims through the whole idle window", () => {
    const gate = quietGate();
    try {
      const start = Date.now();
      let claims = 0;
      for (let second = 1; second <= 45 * 60; second++) {
        setSystemTime(start + second * 1000);
        if (gate.shouldClaim()) claims++;
      }
      expect(claims).toBe(0);
      gate.receive("pending");
      expect(gate.shouldClaim()).toBe(true);
    } finally {
      setSystemTime();
    }
  });

  test("claims again as soon as work is pending, the socket drops or the query fails", () => {
    const pending = quietGate();
    pending.receive("pending");
    expect(pending.shouldClaim()).toBe(true);

    let connected = true;
    const dropped = quietGate(() => connected);
    connected = false;
    expect(dropped.shouldClaim()).toBe(true);

    const failed = quietGate();
    failed.receive("unknown");
    expect(failed.shouldClaim()).toBe(true);
  });

  test("reports delivered steers without waiting for new work", () => {
    expect(quietGate().shouldClaim(true)).toBe(true);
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
