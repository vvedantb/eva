import { convexTest } from "convex-test";
import { v } from "convex/values";
import { afterEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { api, internal } from "../convex/_generated/api";
import { internalAction } from "../convex/_generated/server";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { drainSteers } from "../convex/_chat/steerClaim";
import { encryptValue } from "../convex/encryption";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const MODEL = "claude:sonnet";
const OWNER = "clerk|data-owner";
const TEAMMATE = "clerk|data-teammate";

const replySchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })),
    isError: z.boolean().optional(),
  }),
});

async function ownerWithPrivateOtherRepo() {
  const credentialReads: string[] = [];
  const t = convexTest(schema, {
    ...modules,
    "../convex/mcp/routes.ts": async () => ({
      getDecryptedRepoEnvVars: internalAction({
        args: { repoId: v.string() },
        handler: async (_ctx, { repoId }) => {
          credentialReads.push(repoId);
          return [];
        },
      }),
    }),
  });
  const ids = await t.run(async ({ db }) => {
    const owner = await db.insert("users", { clerkId: OWNER });
    const teammate = await db.insert("users", { clerkId: TEAMMATE });
    const stranger = await db.insert("users", { clerkId: "clerk|stranger" });
    const now = Date.now();
    const teamId = await db.insert("teams", {
      name: "team",
      createdBy: owner,
      createdAt: now,
    });
    for (const userId of [owner, teammate]) {
      await db.insert("teamMembers", {
        teamId,
        userId,
        role: "member",
        joinedAt: now,
      });
    }
    const repo = (
      name: string,
      connectedBy: Id<"users">,
      sharedWith?: Id<"teams">,
    ) =>
      db.insert("githubRepos", {
        owner: "acme",
        name,
        installationId: 1,
        connectedBy,
        teamId: sharedWith,
      });
    const home = await repo("home", owner, teamId);
    const other = await repo("other", owner);
    const foreign = await repo("foreign", stranger);
    const sessionId = await insertStandaloneSession(db, {
      repoId: home,
      userId: owner,
      title: "Data",
      status: "active",
    });
    const chatId = await db.insert("sessionChats", {
      sessionId,
      repoId: home,
      userId: owner,
      lastModel: MODEL,
    });
    return { owner, teammate, stranger, home, other, foreign, sessionId, chatId };
  });

  const openTurn = (askedBy: Id<"users">) =>
    t.run(({ db }) =>
      db.insert("turns", {
        entityId: ids.chatId,
        sessionId: ids.sessionId,
        streamingEntityId: String(ids.chatId),
        state: "running",
        open: true,
        turnStartedAt: Date.now(),
        leaseExpiresAt: Date.now() + 120_000,
        leaseGeneration: 1,
        model: MODEL,
        repoId: ids.home,
        askedBy,
      }),
    );

  const callWithOwnerToken = async (
    name: string,
    args: object,
    token: "chat" | "automation" = "chat",
  ) => {
    credentialReads.length = 0;
    const response = await t.action(internal.mcp.nodeActions.handleMcpRequest, {
      clerkUserId: OWNER,
      scopedRepoId: ids.home,
      ...(token === "chat"
        ? {
            entityId: ids.sessionId,
            entityKind: "session" as const,
            chatId: ids.chatId,
          }
        : { entityId: "automation-run" }),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    const { result } = replySchema.parse(JSON.parse(response.body));
    return {
      text: result.content.map((item) => item.text).join("\n"),
      isError: result.isError === true,
      credentialReads: [...credentialReads],
    };
  };

  return { t, ...ids, openTurn, call: callWithOwnerToken };
}

const DATA_TOOLS: Array<[string, object]> = [
  ["postgres_query", { sql: "SELECT 1" }],
  ["run_query", { code: "return 1;" }],
  ["query_table", { table: "users" }],
  ["list_tables", {}],
  ["get_document", { id: "abc123" }],
  ["count_table", { table: "users" }],
];

describe("data tools called from a chat", () => {
  test.each(DATA_TOOLS)(
    "%s reads the chat's own repo by default, and any repo the asker can access",
    async (name, args) => {
      const f = await ownerWithPrivateOtherRepo();
      await f.openTurn(f.owner);

      expect((await f.call(name, args)).credentialReads).toEqual([f.home]);
      expect(
        (await f.call(name, { ...args, repoName: "acme/home" })).credentialReads,
      ).toEqual([f.home]);
      expect(
        (await f.call(name, { ...args, repoName: "acme/other" })).credentialReads,
      ).toEqual([f.other]);

      const byId = await f.call(name, { ...args, repoId: f.foreign });
      expect(byId.credentialReads).toEqual([]);
      expect(byId.text).toContain("you do not have access to this repo");
      const byName = await f.call(name, { ...args, repoName: "acme/foreign" });
      expect(byName.credentialReads).toEqual([]);
      expect(byName.text).toContain("you do not have access to it");
    },
    TIMEOUT_MS,
  );

  test(
    "access lost since the chat began is refused on the next call",
    async () => {
      const f = await ownerWithPrivateOtherRepo();
      await f.openTurn(f.owner);
      const args = { sql: "SELECT 1", repoId: f.other };
      expect((await f.call("postgres_query", args)).credentialReads).toEqual([f.other]);

      await f.t.run(({ db }) =>
        db.patch(f.other, { connectedBy: f.stranger }),
      );

      const refused = await f.call("postgres_query", args);
      expect(refused.credentialReads).toEqual([]);
      expect(refused.text).toContain("you do not have access to this repo");
    },
    TIMEOUT_MS,
  );

  test(
    "a teammate's turn cannot read the owner's repo through the owner's token",
    async () => {
      const f = await ownerWithPrivateOtherRepo();
      await f.openTurn(f.teammate);

      const refused = await f.call("postgres_query", {
        sql: "SELECT 1",
        repoId: f.other,
      });
      expect(refused.credentialReads).toEqual([]);
      expect(refused.text).toContain("you do not have access to this repo");
      expect(
        (await f.call("postgres_query", { sql: "SELECT 1" })).credentialReads,
      ).toEqual([f.home]);
    },
    TIMEOUT_MS,
  );

  test(
    "a teammate who steers the owner's turn must have access too",
    async () => {
      const f = await ownerWithPrivateOtherRepo();
      await f.openTurn(f.owner);
      const args = { sql: "SELECT 1", repoId: f.other };
      expect((await f.call("postgres_query", args)).credentialReads).toEqual([f.other]);

      await f.t.run(async (ctx) => {
        await ctx.db.insert("queuedMessages", {
          parentId: f.chatId,
          content: "read the other database",
          createdAt: 1,
          order: 1,
          userId: f.teammate,
          steer: "requested",
        });
        await ctx.db.patch(f.chatId, { steerRequestedAt: 1 });
        const chat = await ctx.db.get(f.chatId);
        if (!chat) throw new Error("chat missing");
        await drainSteers(ctx, chat, { acceptSteer: true });
      });

      const refused = await f.call("postgres_query", args);
      expect(refused.credentialReads).toEqual([]);
      expect(refused.text).toContain("does not have access to this repo");
    },
    TIMEOUT_MS,
  );

  test(
    "a background continuation keeps the asker of the turn before it",
    async () => {
      const f = await ownerWithPrivateOtherRepo();
      const turnId = await f.openTurn(f.teammate);
      await f.t.run(({ db }) => db.patch(turnId, { open: false, state: "done" }));

      await f.t
        .withIdentity({ subject: OWNER })
        .mutation(api.sessionWorkflow.openSyntheticTurn, { chatId: f.chatId });

      const refused = await f.call("postgres_query", {
        sql: "SELECT 1",
        repoId: f.other,
      });
      expect(refused.credentialReads).toEqual([]);
      expect(refused.text).toContain("you do not have access to this repo");
    },
    TIMEOUT_MS,
  );

  test(
    "with no open turn, or in an automation run, only the own repo is readable",
    async () => {
      const f = await ownerWithPrivateOtherRepo();
      for (const token of ["chat", "automation"] as const) {
        const refused = await f.call(
          "postgres_query",
          { sql: "SELECT 1", repoId: f.other },
          token,
        );
        expect(refused.credentialReads).toEqual([]);
        expect(refused.text).toContain("can read its own repo only");
        expect(
          (await f.call("postgres_query", { sql: "SELECT 1" }, token)).credentialReads,
        ).toEqual([f.home]);
      }
    },
    TIMEOUT_MS,
  );
});

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const rpcSchema = z.object({
  id: z.number().optional(),
  method: z.string(),
  params: z
    .object({
      name: z.string().optional(),
      protocolVersion: z.string().optional(),
      arguments: z.record(z.string(), z.string()).optional(),
    })
    .optional(),
});

function stubSupabase() {
  const calls: Array<{ tool?: string; project?: string; auth: string | null }> =
    [];
  const handler = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const request = new Request(input, init);
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const { id, method, params } = rpcSchema.parse(await request.json());
    if (id === undefined) return new Response(null, { status: 202 });
    const reply = (result: object) =>
      Response.json({ jsonrpc: "2.0", id, result });
    if (method === "initialize") {
      return reply({
        protocolVersion: params?.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "supabase", version: "1" },
      });
    }
    if (method === "tools/list") {
      const inputSchema = {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
      };
      return reply({
        tools: ["list_tables", "get_anon_key"].map((name) => ({
          name,
          inputSchema,
        })),
      });
    }
    calls.push({
      tool: params?.name,
      project: params?.arguments?.project_id,
      auth: request.headers.get("authorization"),
    });
    return reply({ content: [{ type: "text", text: "supabase rows" }] });
  };
  globalThis.fetch = Object.assign(handler, {
    preconnect: realFetch.preconnect,
  });
  return calls;
}

test(
  "supabase tools reach another accessible repo even when the chat's repo has no Supabase, but never return its key",
  async () => {
    const f = await ownerWithPrivateOtherRepo();
    const calls = stubSupabase();
    await f.t.run(({ db }) =>
      db.insert("repoEnvVars", {
        repoId: f.other,
        vars: [
          { key: "SUPABASE_ACCESS_TOKEN", value: "other-token" },
          { key: "SUPABASE_PROJECT_ID", value: "otherproject" },
        ],
        updatedAt: Date.now(),
      }),
    );
    await f.openTurn(f.owner);

    const read = await f.call("supabase_list_tables", { repoId: f.other });
    expect(read.text).toBe("supabase rows");
    expect(calls).toEqual([
      {
        tool: "list_tables",
        project: "otherproject",
        auth: "Bearer other-token",
      },
    ]);

    const key = await f.call("supabase_get_anon_key", { repoId: f.other });
    expect(key.text).toContain("scoped to a different repository");
    const foreign = await f.call("supabase_list_tables", { repoId: f.foreign });
    expect(foreign.text).toContain("you do not have access to this repo");
    expect((await f.call("supabase_list_tables", {})).text).toContain(
      "This repo has no Supabase access",
    );
    expect(calls).toHaveLength(1);
  },
  TIMEOUT_MS,
);

test(
  "supabase tools use the team's connection and the app's project ref, with no pasted token",
  async () => {
    stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
    const f = await ownerWithPrivateOtherRepo();
    const calls = stubSupabase();
    const accessToken = await encryptValue("team-sign-in");
    await f.t.run(async ({ db }) => {
      const home = await db.get(f.home);
      if (!home?.teamId) throw new Error("no team");
      const now = Date.now();
      await db.insert("connectedAccounts", {
        userId: f.owner,
        teamId: home.teamId,
        provider: "supabase",
        actor: "user",
        accessToken,
        accessTokenExpiresAt: now + 60 * 60 * 1000,
        createdAt: now,
        updatedAt: now,
      });
      await db.patch(f.home, {
        connectors: [{ provider: "supabase", scope: "abcdefghijklmnopqrst" }],
      });
    });
    await f.openTurn(f.owner);

    expect((await f.call("supabase_list_tables", {})).text).toBe(
      "supabase rows",
    );
    expect(calls).toEqual([
      {
        tool: "list_tables",
        project: "abcdefghijklmnopqrst",
        auth: "Bearer team-sign-in",
      },
    ]);
    unstubAllEnvs();
  },
  TIMEOUT_MS,
);
