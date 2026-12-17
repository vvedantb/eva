import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import { encodeRepoParam } from "@/lib/utils/repoUrl";

/** Chat to list or create rows for (`listForSource` / `create`). */
export type ChatSourceArg = FunctionArgs<
  typeof api.docs.listForSource
>["source"];

/** Resolved source on a doc or artifact row. */
export type ChatSource = NonNullable<
  FunctionReturnType<typeof api.docs.listForSource>[number]["source"]
>;

export type ChatSourceKind = ChatSource["kind"];
export {
  chatSourceKindLabel,
  chatSourceLabel,
  chatSourceShortLabel,
} from "@eva/shared";

/**
 * Route into the source chat's sandbox tab, or null when numId is missing. A
 * quick task's (`task`) numId is the task's, so it goes through the old
 * `/quick-tasks/N/sandbox/<tab>` address, which finds its session.
 */
export function chatSourceRoute<Tab extends "documents" | "artifacts">(
  source: ChatSource,
  sandboxTab: Tab,
):
  | {
      to:
        | "/$owner/$repo/sessions/$numId/$sandboxTab"
        | "/$owner/$repo/projects/$numId/eva/$sandboxTab";
      params: { owner: string; repo: string; numId: string; sandboxTab: Tab };
    }
  | {
      to: "/$owner/$repo/quick-tasks/$";
      params: { owner: string; repo: string; _splat: string };
    }
  | null {
  if (source.numId === undefined) return null;
  const repo = encodeRepoParam(source.repo, source.rootDirectory);
  if (source.kind === "task") {
    return {
      to: "/$owner/$repo/quick-tasks/$",
      params: {
        owner: source.owner,
        repo,
        _splat: `${source.numId}/sandbox/${sandboxTab}`,
      },
    };
  }
  const params = {
    owner: source.owner,
    repo,
    numId: String(source.numId),
    sandboxTab,
  };
  if (source.kind === "session") {
    return { to: "/$owner/$repo/sessions/$numId/$sandboxTab", params };
  }
  return { to: "/$owner/$repo/projects/$numId/eva/$sandboxTab", params };
}
