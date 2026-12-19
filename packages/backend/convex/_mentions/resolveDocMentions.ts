import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { CHIP_TOKEN_REGEX } from "@eva/shared/mentionText";
import type { DataMentionKind } from "./dataKinds";
import { findReadableMention } from "./findEntity";

interface ResolvedDocMention {
  kind: "document";
  title: string;
  content: string;
  repo: string | null;
}

interface ResolvedMcpMention {
  kind: Exclude<DataMentionKind, "document">;
  title: string;
  id: string;
  repo: string | null;
}

export interface ResolvedMentionsResult {
  resolvedMessage: string;
  prefixBlock: string;
}

export interface MentionScope {
  repoId: Id<"githubRepos">;
  userId: Id<"users">;
}

function dataTokenMatches(message: string) {
  return [...message.matchAll(CHIP_TOKEN_REGEX)].filter(
    (match) => match[1] !== "/",
  );
}

const CHAT_REF: Record<
  Exclude<DataMentionKind, "document">,
  { label: string; agentKind: "session" | "task" | "project" }
> = {
  quickTask: { label: "Quick task", agentKind: "task" },
  session: { label: "Session", agentKind: "session" },
  project: { label: "Project", agentKind: "project" },
};

export async function resolveDocMentions(
  ctx: QueryCtx,
  message: string,
  scope: MentionScope,
): Promise<ResolvedMentionsResult> {
  const matches = dataTokenMatches(message);
  if (matches.length === 0) {
    return { resolvedMessage: message, prefixBlock: "" };
  }

  const ids = [...new Set(matches.map((match) => match[3]))];
  const resolved = await Promise.all(
    ids.map((rawId) => resolveMention(ctx, rawId, scope)),
  );
  const docs: ResolvedDocMention[] = [];
  const mcpRefs: ResolvedMcpMention[] = [];
  for (const mention of resolved) {
    if (mention === null) continue;
    if (mention.kind === "document") docs.push(mention);
    else mcpRefs.push(mention);
  }

  const resolvedMessage = stripMentionTokens(message);

  const sections: string[] = [];

  if (docs.length > 0) {
    const docSections = docs.map(
      (doc) =>
        `### ${doc.title}${doc.repo === null ? "" : ` (repo ${doc.repo})`}\n${doc.content}`,
    );
    sections.push(
      `## Referenced documents\n\n${docSections.join("\n\n---\n\n")}`,
    );
  }

  if (mcpRefs.length > 0) {
    const lines = mcpRefs.map((ref) => {
      const { label, agentKind } = CHAT_REF[ref.kind];
      const repo = ref.repo === null ? "" : `, repo \`${ref.repo}\``;
      return `- ${label} "${ref.title}": kind \`${agentKind}\`, id \`${ref.id}\`${repo}`;
    });
    sections.push(
      [
        "## Referenced Eva data",
        "",
        "The user referenced these Eva chats. Before you answer, call `get_agent_state` with each kind and id to read its status, pull requests and recent messages. Do not invent details.",
        "",
        ...lines,
      ].join("\n"),
    );
  }

  if (sections.length === 0) {
    return { resolvedMessage, prefixBlock: "" };
  }

  const prefixBlock = `${sections.join("\n\n---\n\n")}\n\n---`;
  return { resolvedMessage, prefixBlock };
}

async function resolveMention(
  ctx: QueryCtx,
  rawId: string,
  scope: MentionScope,
): Promise<ResolvedDocMention | ResolvedMcpMention | null> {
  const entity = await findReadableMention(ctx.db, rawId, scope.userId);
  if (!entity) return null;
  const repoRow =
    entity.repoId === scope.repoId ? null : await ctx.db.get(entity.repoId);
  const repo = repoRow ? `${repoRow.owner}/${repoRow.name}` : null;
  if (entity.kind === "document") {
    return {
      kind: "document",
      title: entity.row.title,
      content: entity.row.content,
      repo,
    };
  }
  return { kind: entity.kind, title: entity.row.title, id: entity.row._id, repo };
}

export function stripMentionTokens(message: string): string {
  return message.replace(CHIP_TOKEN_REGEX, (full, char: string, title: string) =>
    char === "/" ? full : `${char}${title}`,
  );
}
