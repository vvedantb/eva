import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import { entityPathSegment } from "@/lib/numId";
import { sessionRowHref } from "@/lib/utils/sessionRowHref";
import { DOC_VIEWER_DEFAULT_TAB } from "@/lib/docViewerTabs";

type MentionEntity = NonNullable<FunctionReturnType<typeof api.mentions.getEntity>>;

/** The Eva path a `#` mention chip opens; null when the entity has no number yet. */
export function dataMentionPath(entity: MentionEntity): string | null {
  const segment =
    entity.numId !== undefined ? entityPathSegment({ numId: entity.numId }) : null;
  if (!segment) return null;
  const basePath = entity.repoPath;
  switch (entity.kind) {
    case "document":
      return `${basePath}/documents/${segment}/${DOC_VIEWER_DEFAULT_TAB}`;
    case "session":
      return `${basePath}/sessions/${segment}`;
    case "project":
      return `${basePath}/projects/${segment}`;
    case "quickTask":
      return sessionRowHref(basePath, entity);
  }
}
