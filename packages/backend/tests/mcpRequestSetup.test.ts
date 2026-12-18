import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { v } from "convex/values";
import { internal } from "../convex/_generated/api";
import { internalAction } from "../convex/_generated/server";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

async function fixture() {
  let discoveries = 0;
  const t = convexTest(schema, {
    ...modules,
    "../convex/mcp/routes.ts": async () => ({
      getDecryptedRepoEnvVars: internalAction({
        args: { repoId: v.string() },
        handler: async () => {
          discoveries++;
          return [];
        },
      }),
    }),
  });
  const clerkUserId = "mcp-request-test";
  const scopedRepoId = await t.run(async ({ db }) => {
    const connectedBy = await db.insert("users", { clerkId: clerkUserId });
    return db.insert("githubRepos", {
      owner: "eva", name: "bench", installationId: 1, connectedBy,
    });
  });
  const request = (method: string, params: object = {}) =>
    t.action(internal.mcp.nodeActions.handleMcpRequest, {
      clerkUserId,
      scopedRepoId,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  return { request, discoveries: () => discoveries };
}

test("ping and direct Eva calls skip discovery while enforcing visibility and argument checks", async () => {
  const { request, discoveries } = await fixture();
  expect((await request("ping")).body).toContain('"result":{}');
  const call = (name: string) => request("tools/call", { name, arguments: {} });
  expect((await call("get_document")).body).toContain("Invalid arguments");
  expect((await call("ask_teammate")).body).toContain("not found");
  expect(discoveries()).toBe(0);
  expect((await call("supabase_execute_sql")).body).toContain("not found");
  expect(discoveries()).toBe(1);
});

test("initialization advertises tools and catalog requests retain full discovery", async () => {
  const { request, discoveries } = await fixture();
  const init = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  });
  expect(init.body).toContain('"tools":{"listChanged":true}');
  expect(discoveries()).toBe(1);
  const list = await request("tools/list");
  expect(list.body).toContain('"name":"execute"');
  expect(list.body).toContain('"name":"get_document"');
  expect(list.body).not.toContain('"name":"ask_teammate"');
  expect(discoveries()).toBe(2);
  const search = await request("tools/call", {
    name: "search_tools", arguments: { query: "get_document" },
  });
  expect(search.body).toContain("get_document");
  expect(discoveries()).toBe(3);
});
