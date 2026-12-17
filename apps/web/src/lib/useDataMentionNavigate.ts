import { useNavigate } from "@tanstack/react-router";
import { useConvex } from "convex/react";
import { api } from "@eva/backend";
import { useChatTaskLinks } from "@/lib/components/chat/ChatTaskLinkContext";
import { entityPathSegment } from "@/lib/numId";
import { sessionRowHref } from "@/lib/utils/sessionRowHref";
import { DOC_VIEWER_DEFAULT_TAB } from "@/lib/search-params";

/**
 * Navigates to a Data `#` mention target (document / session / project /
 * quick task) in its own repo, which `mentions.getEntity` returns with kind
 * and numId. In a project chat, one of the project's tasks opens as its chat
 * tab.
 */
export function useDataMentionNavigate() {
  const navigate = useNavigate();
  const convex = useConvex();
  const taskLinks = useChatTaskLinks();

  return async (entityId: string) => {
    const taskNumId = taskLinks?.taskNumId(entityId);
    if (taskLinks !== null && taskNumId !== undefined) {
      taskLinks.openTask(taskNumId);
      return;
    }
    const entity = await convex.query(api.mentions.getEntity, { id: entityId });
    if (!entity) return;

    const segment =
      entity.numId !== undefined
        ? entityPathSegment({ numId: entity.numId })
        : null;
    if (!segment) return;

    const basePath = entity.repoPath;
    if (entity.kind === "document") {
      navigate({
        to: `${basePath}/docs/${segment}/${DOC_VIEWER_DEFAULT_TAB}`,
      });
      return;
    }
    if (entity.kind === "session") {
      navigate({ to: `${basePath}/sessions/${segment}` });
      return;
    }
    if (entity.kind === "project") {
      navigate({ to: `${basePath}/projects/${segment}` });
      return;
    }
    navigate({ to: sessionRowHref(basePath, entity) });
  };
}
