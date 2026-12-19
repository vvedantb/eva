import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import type { ChatSourceKind } from "@eva/shared";
import { encodeRepoParam } from "@/lib/utils/repoUrl";

export type ChatSourceArg = FunctionArgs<
  typeof api.docs.listForSource
>["source"];

type StoredChatSource = NonNullable<
  FunctionReturnType<typeof api.docs.listForSource>[number]["source"]
>;

export type ChatSource = Omit<StoredChatSource, "kind"> & { kind: ChatSourceKind };

export type { ChatSourceKind } from "@eva/shared";
export {
  asProjectTaskSource,
  chatSourceKindLabel,
  chatSourceLabel,
  chatSourceShortLabel,
} from "@eva/shared";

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
  | null {
  if (source.numId === undefined) return null;
  const repo = encodeRepoParam(source.repo, source.rootDirectory);
  const params = {
    owner: source.owner,
    repo,
    numId: String(source.numId),
    sandboxTab,
  };
  if (source.kind === "project") {
    return { to: "/$owner/$repo/projects/$numId/eva/$sandboxTab", params };
  }
  return { to: "/$owner/$repo/sessions/$numId/$sandboxTab", params };
}
