import { defineMcpServerInfo } from "@vvedantb/server";
import type { Implementation } from "@modelcontextprotocol/sdk/types.js";

const FALLBACK_WEB_APP_URL = "https://eva.vedantb.com";

/**
 * MCP `instructions`, sent once on `initialize`. Clients put this in every
 * session's system prompt, so agents know when to reach for Eva unprompted
 * and which tool reads which database without calling list_repos first.
 */
export function evaMcpInstructions({
  hasSupabase,
  repoPrompts,
}: {
  hasSupabase: boolean;
  repoPrompts: ReadonlyArray<{ repo: string; prompt: string }>;
}): string {
  const lines = [
    "Eva runs coding agents in remote sandboxes against the user's GitHub repos. It also gives read access to each repo's app data.",
    "Use Eva tools without being asked when the user asks about their app's data (records, counts, users, prod or staging), or about Eva sessions, tasks, projects, automations or previews.",
    "",
    "Data tools (all read-only):",
    '- run_query, query_table, list_tables, get_document, count_table: a repo\'s Convex database. Default is prod; pass environment "staging" for staging.',
    "- postgres_query: a repo's Postgres read replica.",
    ...(hasSupabase
      ? [
          "- supabase_*: a repo's Supabase project. supabase_execute_sql runs as a read-only Postgres role.",
        ]
      : []),
    "",
    "Call list_repos for repo ids. Follow each repo's routing rules for which tool and database to use, and ask the user when the rules or the request are unclear.",
  ];
  if (repoPrompts.length > 0) {
    lines.push(
      "",
      "Repo routing rules:",
      ...repoPrompts.map(({ repo, prompt }) => `[${repo}]: ${prompt}`),
    );
  }
  return lines.join("\n");
}

/** MCP `serverInfo` for Eva's hosted /mcp; branding follows the deployment's WEB_APP_URL. */
export function evaMcpServerInfo(
  webAppUrl: string | undefined,
): Implementation {
  const websiteUrl =
    webAppUrl?.trim().replace(/\/+$/, "") || FALLBACK_WEB_APP_URL;
  return {
    ...defineMcpServerInfo({ name: "eva-mcp", version: "1.0.0" }),
    title: "Eva",
    websiteUrl,
    icons: [
      {
        src: `${websiteUrl}/icon.png`,
        mimeType: "image/png",
        sizes: ["1024x1024"],
      },
    ],
  };
}
