import { afterEach, beforeEach, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import type { Server, ServerWebSocket } from "bun";
import { z } from "zod";
import { freshModules } from "./freshModules.js";

const ENV = {
  EVA_VM_RENEWAL: "ticket",
  ENTITY_ID: "session",
  ENTITY_ID_FIELD: "sessionId",
};
const MINUTE = 60_000;
const ISSUED_AT = Math.floor(Date.now() / 1000);
let saved: NodeJS.ProcessEnv;
let server: Server<undefined>;
let renewalWorks: boolean;
let renewals: number;
let expired: Set<string>;
let presented: string[];
let sockets: ServerWebSocket<undefined>[];
let rejectExpired: (ws: ServerWebSocket<undefined>) => void;

function part(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function jwt(id: string): string {
  return `${part({ alg: "none" })}.${part({ jti: id, iat: ISSUED_AT, exp: ISSUED_AT + 15 * 60 })}.x`;
}

const authenticateMessage = z.object({
  type: z.literal("Authenticate"),
  value: z.string(),
  baseVersion: z.number(),
});

const ZERO_TS = "AAAAAAAAAAA=";

function resetWithoutAuthError(ws: ServerWebSocket<undefined>): void {
  ws.terminate();
}

function onSyncMessage(ws: ServerWebSocket<undefined>, raw: string): void {
  const { success, data: message } = authenticateMessage.safeParse(
    JSON.parse(raw),
  );
  if (!success) return;
  presented.push(message.value);
  if (expired.has(message.value)) {
    rejectExpired(ws);
    return;
  }
  ws.send(
    JSON.stringify({
      type: "Transition",
      startVersion: {
        querySet: 0,
        identity: message.baseVersion,
        ts: ZERO_TS,
      },
      endVersion: {
        querySet: 0,
        identity: message.baseVersion + 1,
        ts: ZERO_TS,
      },
      modifications: [],
    }),
  );
}

async function until(check: () => boolean): Promise<void> {
  const deadline = performance.now() + 4000;
  while (!check()) {
    if (performance.now() > deadline) throw new Error("condition never held");
    await Bun.sleep(5);
  }
}

beforeEach(() => {
  renewalWorks = true;
  renewals = 0;
  expired = new Set();
  presented = [];
  sockets = [];
  rejectExpired = resetWithoutAuthError;
  server = Bun.serve({
    port: 0,
    fetch(request, self) {
      if (self.upgrade(request)) return undefined;
      renewals++;
      return renewalWorks
        ? Response.json({ value: jwt("renewed-" + renewals) })
        : new Response("{}", { status: 500 });
    },
    websocket: {
      open: (ws) => void sockets.push(ws),
      message: (ws, raw) => onSyncMessage(ws, String(raw)),
    },
  });
  saved = { ...process.env };
  Object.assign(process.env, ENV, {
    CONVEX_URL: server.url.origin,
    CONVEX_TOKEN: jwt("boot"),
  });
  freshModules();
});

afterEach(async () => {
  setSystemTime();
  mock.restore();
  process.env = saved;
  freshModules();
  await server.stop(true);
});

test("ordinary callers keep the cached token until minute 12 and share one renewal", async () => {
  const { currentVmToken } = await import("../http/convexClient.js");
  const start = Date.now();
  setSystemTime(start + 11 * MINUTE);
  expect(await currentVmToken()).toBe(jwt("boot"));
  expect(renewals).toBe(0);
  setSystemTime(start + 13 * MINUTE);
  expect(
    await Promise.all([currentVmToken(), currentVmToken(true)]),
  ).toEqual([jwt("renewed-1"), jwt("renewed-1")]);
  expect(renewals).toBe(1);
});

test("a failed renewal keeps the old token and holds back even forced requests", async () => {
  const { currentVmToken } = await import("../http/convexClient.js");
  const start = Date.now();
  setSystemTime(start);
  renewalWorks = false;
  expect(await currentVmToken(true)).toBe(jwt("boot"));
  await currentVmToken(true);
  await currentVmToken();
  expect(renewals).toBe(1);
  renewalWorks = true;
  setSystemTime(start + 1000);
  expect(await currentVmToken()).toBe(jwt("renewed-2"));
});

test("the subscription renews its token as soon as the first one is accepted", async () => {
  const { openClaimGate } = await import("../runtime/claimGate.js");
  openClaimGate();
  await until(() => presented.length === 2);
  expect(presented).toEqual([jwt("boot"), jwt("renewed-1")]);
});

async function openGateThatReconnectsWithBootToken(): Promise<() => void> {
  const timers = spyOn(globalThis, "setInterval");
  renewalWorks = false;
  const { openClaimGate } = await import("../runtime/claimGate.js");
  openClaimGate();
  await until(() => renewals === 1);

  expired.add(jwt("boot"));
  sockets[0].terminate();
  await until(() => presented.length >= 2);
  expect(new Set(presented)).toEqual(new Set([jwt("boot")]));

  renewalWorks = true;
  const check = timers.mock.calls.find(([, ms]) => ms === 30_000)?.[0];
  if (typeof check !== "function") throw new Error("no recovery check");
  return () => check();
}

test("a socket stuck on an expired token comes back with the renewed one", async () => {
  const start = Date.now();
  setSystemTime(start);
  const check = await openGateThatReconnectsWithBootToken();
  setSystemTime(start + 16 * MINUTE);
  check();
  await until(() => presented.includes(jwt("renewed-2")));
});

test("an open socket is replaced once its token has expired, and not before", async () => {
  const start = Date.now();
  setSystemTime(start);
  rejectExpired = () => {};
  const check = await openGateThatReconnectsWithBootToken();

  setSystemTime(start + 13 * MINUTE);
  check();
  await Bun.sleep(50);
  expect(renewals).toBe(1);
  expect(sockets).toHaveLength(2);

  setSystemTime(start + 16 * MINUTE);
  check();
  await until(() => presented.includes(jwt("renewed-2")));
});
