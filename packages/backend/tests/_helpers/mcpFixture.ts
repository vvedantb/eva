import { convexTest } from "convex-test";
import { v } from "convex/values";
import { internal } from "../../convex/_generated/api";
import { internalAction } from "../../convex/_generated/server";
import schema from "../../convex/schema";
import { modules } from "./convexModules";

export async function mcpFixture() {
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
