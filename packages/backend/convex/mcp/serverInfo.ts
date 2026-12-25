import { defineMcpServerInfo } from "@vvedantb/server";
import type { Implementation } from "@modelcontextprotocol/sdk/types.js";

const FALLBACK_WEB_APP_URL = "https://eva.vedantb.com";

export function evaMcpInstructions({
  hasSupabase,
}: {
  hasSupabase: boolean;
}): string {
  return [
    "Eva runs coding agents in remote sandboxes against the user's GitHub repos. It also gives read access to each repo's app data.",
    "",
    "Rules:",
    "- Use Eva tools without being asked when the user asks about their app's data (records, counts, users, prod or staging), or about Eva sessions, projects, automations or previews.",
    "- Call list_repos first. It returns repo ids and each repo's routing rules for which tool and database to use. Follow them.",
    "- Default to production. Use staging only when the user or the routing rules say so.",
    "- Never write to production data. The data tools below are read-only; do not look for deploy keys or connection strings to get around that.",
    "- Ask the user when the rules or the request are unclear.",
    "",
    "Data tools (all read-only):",
    '- run_query, query_table, list_tables, get_document, count_table: a repo\'s Convex database. Default is prod; pass environment "staging" for staging.',
    "- postgres_query: a repo's Postgres read replica.",
    "- Each works on any repo the user can access: pass repoName. In an Eva chat, naming no repo means the chat's own repo.",
    ...(hasSupabase
      ? [
          "- supabase_*: a repo's Supabase project. supabase_execute_sql runs as a read-only Postgres role.",
        ]
      : []),
  ].join("\n");
}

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
