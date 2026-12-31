import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { getTokenThroughOutage } from "./tokenThroughOutage";

const HOUR_MS = 3_600_000;

class ClerkAnswer extends Error {}
const isClerkAnswer = (error: Error) => error instanceof ClerkAnswer;
const offline = () => Promise.reject(new Error("Network request failed"));

const network = new EventTarget();
const { addEventListener, removeEventListener } = globalThis;

beforeEach(() => {
  jest.useFakeTimers();
  Object.assign(globalThis, {
    addEventListener: network.addEventListener.bind(network),
    removeEventListener: network.removeEventListener.bind(network),
  });
});
afterEach(() => {
  jest.useRealTimers();
  Object.assign(globalThis, { addEventListener, removeEventListener });
});

function session(id: string, answers: (() => Promise<string | null>)[]) {
  const state = {
    id,
    status: "active",
    expireAt: new Date(Date.now() + HOUR_MS),
    calls: 0,
    getToken: () => {
      state.calls += 1;
      return (answers.shift() ?? offline)();
    },
  };
  return state;
}

type Clerk = { session: ReturnType<typeof session> | null };

const request = (clerk: Clerk) =>
  getTokenThroughOutage(clerk, {}, isClerkAnswer);

async function settle() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

async function goOnline() {
  network.dispatchEvent(new Event("online"));
  await settle();
}

test("a network failure waits and returns the new token once online", async () => {
  const a = session("a", [offline, () => Promise.resolve("new")]);
  const token = request({ session: a });
  await settle();
  expect(a.calls).toBe(1);
  await goOnline();
  expect(await token).toBe("new");
});

test("retries back off where there is no online event", async () => {
  Object.assign(globalThis, {
    addEventListener: undefined,
    removeEventListener: undefined,
  });
  const a = session("a", []);
  void request({ session: a });
  await settle();
  for (const [ms, calls] of [[999, 1], [1, 2], [1_999, 2], [1, 3]] as const) {
    jest.advanceTimersByTime(ms);
    await settle();
    expect(a.calls).toBe(calls);
  }
});

test("an answer from Clerk is not retried", async () => {
  const refusal = new ClerkAnswer("refused");
  const a = session("a", [() => Promise.reject(refusal)]);
  await expect(request({ session: a })).rejects.toBe(refusal);
  expect(a.calls).toBe(1);
});

test.each([
  ["sign-out", () => null],
  ["user switch", () => session("b", [() => Promise.resolve("b token")])],
  ["revocation", () => ({ ...session("a", []), status: "revoked" })],
])("%s during the wait yields no token and no request", async (_, next) => {
  const a = session("a", [offline, () => Promise.resolve("stale")]);
  const clerk: Clerk = { session: a };
  const token = request(clerk);
  await settle();
  const after = next();
  clerk.session = after;
  await goOnline();
  expect(await token).toBeNull();
  expect(a.calls).toBe(1);
  expect(after?.calls ?? 0).toBe(0);
});

test("a token that lands after sign-out is dropped", async () => {
  let land = (_token: string) => {};
  const late = new Promise<string>((resolve) => {
    land = resolve;
  });
  const clerk: Clerk = { session: session("a", [() => late]) };
  const token = request(clerk);
  clerk.session = null;
  land("late");
  expect(await token).toBeNull();
});

test("the wait ends when the session expires offline", async () => {
  const a = session("a", []);
  a.expireAt = new Date(Date.now() + 500);
  const token = request({ session: a });
  await settle();
  jest.advanceTimersByTime(500);
  expect(await token).toBeNull();
  expect(a.calls).toBe(1);
});
