import { convexTest } from "convex-test";
import { afterEach, expect, mock, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const realSign = { ...(await import("../convex/sandboxJwt")) };
mock.module("../convex/sandboxJwt", () => ({
  ...realSign,
  signSandboxUserJwt: async () => "jwt",
}));

const realFetch = globalThis.fetch;
const realCloudUrl = process.env.CONVEX_CLOUD_URL;

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realCloudUrl === undefined) delete process.env.CONVEX_CLOUD_URL;
  else process.env.CONVEX_CLOUD_URL = realCloudUrl;
});

test("a session that was created is reported as created when only its watch fails", async () => {
  process.env.CONVEX_CLOUD_URL = "https://eva.convex.cloud";
  const calls: string[] = [];
  const answer = async (_url: string | URL | Request, init?: RequestInit) => {
    const { path } = JSON.parse(String(init?.body));
    calls.push(path);
    return Response.json(
      path === "chats:start"
        ? { status: "success", value: { sessionId: "s1", numId: 7 } }
        : { status: "error", errorMessage: "Server Error", errorData: "Chat archived" },
    );
  };
  globalThis.fetch = Object.assign(answer, { preconnect: realFetch.preconnect });
  const t = convexTest(schema, modules);
  const created = await t.action(
    internal.mcp.nodeActions.orchestratorCreateSession,
    {
      clerkUserId: "clerk|ave",
      repoId: "r1",
      message: "Build it",
      aveThreadId: "a1",
    },
  );
  expect(created).toMatchObject({ sessionId: "s1", numId: 7 });
  expect(calls).toEqual(["chats:start", "orchestratorWatch:setSessionWatchedBy"]);
});
