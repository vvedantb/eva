import { expect, test } from "bun:test";
import { reduceSandboxPage, waitForSandboxPage, type SandboxPage } from "./sandboxPage";

test("a refresh keeps the shown page, and an error is gone once it is ready again", () => {
  let state: SandboxPage<string> = { status: "ready", page: "a" };
  state = reduceSandboxPage(state, { type: "check" });
  expect(state).toEqual({ status: "ready", page: "a" });
  state = reduceSandboxPage(state, { type: "waiting" });
  expect(state).toEqual({ status: "loading", stale: "a" });
  state = reduceSandboxPage(state, { type: "failed", message: "no" });
  expect(state).toEqual({ status: "failed", message: "no", stale: "a" });
  state = reduceSandboxPage(state, { type: "check" });
  expect(state).toEqual({ status: "ready", page: "a" });
});

test("an answer that lands after a newer load started is dropped", async () => {
  const load = new AbortController();
  const answer = Promise.withResolvers<{ ready: boolean }>();
  const wait = waitForSandboxPage({
    check: () => answer.promise,
    signal: load.signal,
    retryDelay: () => 0,
  });
  load.abort();
  answer.resolve({ ready: true });
  expect((await wait).kind).toBe("aborted");
});

test("an abort during the pause between checks stops the loop", async () => {
  const load = new AbortController();
  let checks = 0;
  const wait = waitForSandboxPage({
    check: async () => {
      checks += 1;
      return { ready: false };
    },
    signal: load.signal,
    retryDelay: () => 60_000,
    onWaiting: () => queueMicrotask(() => load.abort()),
  });
  expect((await wait).kind).toBe("aborted");
  expect(checks).toBe(1);
});

test("gives up after the last allowed check", async () => {
  let checks = 0;
  const wait = await waitForSandboxPage({
    check: async () => {
      checks += 1;
      return { ready: false };
    },
    signal: new AbortController().signal,
    retryDelay: () => 0,
    maxAttempts: 3,
  });
  expect(wait.kind).toBe("exhausted");
  expect(checks).toBe(3);
});
