"use node";

import { v } from "convex/values";
import { z } from "zod";
import { authAction, getActionRepoWithAccess } from "./functions";
import { LINEAR_MCP_URL } from "./_connectors/providers";
import { resolveConnectorToken } from "./_connectors/resolve";

interface LinearIssue {
  identifier: string;
  title: string;
  description: string;
}

const toolResultSchema = z.object({
  result: z
    .object({
      isError: z.boolean().optional(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
    })
    .optional(),
});

const mcpIssueSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullish().transform((value) => value ?? ""),
});

function sseOrJsonPayload(body: string): string {
  const dataLine = body
    .split("\n")
    .find((line) => line.startsWith("data:"));
  return dataLine ? dataLine.slice("data:".length) : body;
}

async function fetchIssue(
  token: string,
  identifier: string,
): Promise<LinearIssue | null> {
  const response = await fetch(LINEAR_MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_issue", arguments: { id: identifier } },
    }),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(
      `Linear request failed (${response.status}): ${body.slice(0, 300)}`,
    );
  }
  const result = toolResultSchema.parse(JSON.parse(sseOrJsonPayload(body))).result;
  const text = result?.content.find((item) => item.type === "text")?.text;
  if (!result || result.isError || !text) return null;
  const issue = mcpIssueSchema.safeParse(JSON.parse(text));
  if (!issue.success) return null;
  return {
    identifier: issue.data.id,
    title: issue.data.title,
    description: issue.data.description,
  };
}

/**
 * Fetches Linear issues through Linear's MCP `get_issue` tool. The MCP server
 * takes both Eva's Linear sign-in and a personal `LINEAR_API_KEY`.
 */
export const fetchIssues = authAction({
  args: {
    repoId: v.id("githubRepos"),
    identifiers: v.array(v.string()),
  },
  returns: v.array(
    v.object({
      identifier: v.string(),
      title: v.string(),
      description: v.string(),
    }),
  ),
  handler: async (ctx, args): Promise<LinearIssue[]> => {
    await getActionRepoWithAccess(ctx, args.repoId);
    const picked = await resolveConnectorToken(
      ctx,
      ctx.userId,
      "linear",
      args.repoId,
    );
    if (!picked) {
      throw new Error(
        "Connect Linear in Settings → Connections, or add LINEAR_API_KEY to team or repo env vars.",
      );
    }

    if (args.identifiers.length === 0) {
      return [];
    }
    if (args.identifiers.length > 50) {
      throw new Error("At most 50 Linear issues can be fetched at once");
    }
    if (args.identifiers.some((identifier) => identifier.length > 100)) {
      throw new Error("Linear issue identifiers must be 100 characters or less");
    }

    const issues = await Promise.all(
      args.identifiers.map((identifier) => fetchIssue(picked.token, identifier)),
    );
    return issues.filter((issue) => issue !== null);
  },
});
