import { once } from "node:events";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

async function worker() {
  const { applyCanonicalEvents, parseToCanonical } = await import("../../callback-src/parse/canonical.ts");
  const { callbackState, resetAttemptState } = await import("../../callback-src/runtime/state.ts");
  const resume = Array.from({ length: 1000 }, (_, i) => JSON.stringify({ type: "item.agent_message.delta", delta: "token" + i }));
  const token = data => applyCanonicalEvents(parseToCanonical(JSON.parse(data), "codex"));
  console.log("ready");
  for await (const command of createInterface({ input: process.stdin })) {
    if (command === "cancel") {
      resetAttemptState();
      if (callbackState.currentStreamedContent) throw new Error("Stale stream after reset");
      console.log("stopped");
      return;
    }
    if (command !== "run") throw new Error("Unexpected benchmark command");
    callbackState.activeAttemptStartedAt = Date.now();
    const start = performance.now();
    for (const event of resume) token(event);
    if (!callbackState.currentStreamedContent.endsWith("token999")) throw new Error("Missing context");
    const restored = performance.now();
    for (let i = 0; i < 100; i++) {
      const trackingId = String(i);
      applyCanonicalEvents([
        { kind: "push_step", trackingId, step: { type: "tool", label: "Test", toolUseId: trackingId, status: "active" } },
        { kind: "complete_tool", trackingId },
      ]);
    }
    if (callbackState.inFlightToolUses !== 0 || callbackState.accumulatedSteps.at(-1)?.status !== "complete")
      throw new Error("Unsettled tool calls");
    console.log(JSON.stringify({ restoreMs: restored - start, toolOverheadMs: (performance.now() - restored) / 100 }));
  }
}

async function batch(size) {
  const workers = [];
  try {
    for (let i = 0; i < size; i++) {
      const child = spawn(process.env.BUN || "bun", [fileURLToPath(import.meta.url), "worker"], {
        env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, STREAMING_HMAC: "", CONVEX_SITE_URL: "" },
        stdio: ["pipe", "pipe", "inherit"], timeout: 30000,
      });
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
      workers.push({ child, lines, exit: once(child, "exit") });
    }
    const expectLine = async (lines, expected) => {
      if ((await lines.next()).value !== expected) throw new Error("Worker missing " + expected);
    };
    await Promise.all(workers.map(({ lines }) => expectLine(lines, "ready")));
    const values = await Promise.all(workers.map(async ({ child, lines, exit }) => {
      const start = performance.now();
      child.stdin.write("run\n");
      const result = JSON.parse((await lines.next()).value);
      const cancel = performance.now();
      child.stdin.end("cancel\n");
      await expectLine(lines, "stopped");
      const cancelMs = performance.now() - cancel;
      if ((await exit)[0] !== 0) throw new Error("Callback worker crashed");
      return { ...result, roundTripMs: cancel - start, cancelMs };
    }));
    for (const [name, budget] of Object.entries({ toolOverheadMs: 10, restoreMs: 3000, roundTripMs: 5000, cancelMs: 2000 })) {
      const sorted = values.map(row => row[name]).sort((a, b) => a - b);
      if (!sorted.every(Number.isFinite)) throw new Error("Invalid worker measurement");
      const p95 = sorted[Math.ceil(size * 0.95) - 1];
      console.log(JSON.stringify({ workers: size, name, p50: sorted[Math.ceil(size / 2) - 1], p95, budget }));
      if (p95 > budget) process.exitCode = 1;
    }
  } finally {
    for (const { child } of workers) if (child.exitCode === null) child.kill();
  }
}

if (process.argv[2] === "worker") await worker();
else for (const size of [5, 10, 20]) await batch(size);
