import { useNavigate } from "@tanstack/react-router";
import { useConvex } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { useChatTaskLinks } from "@/lib/components/chat/ChatTaskLinkContext";
import { entityPathSegment } from "@/lib/numId";
import { DOC_VIEWER_DEFAULT_TAB } from "@/lib/search-params";

/**
 * Navigates to a Data `@` mention target (document / session / project /
 * quick task) using `mentions.getEntity` to resolve kind + numId. Without a
 * repo (Manager Ave) there is nothing to resolve against, so it does nothing.
 * In a project chat, one of the project's tasks opens as its chat tab.
 */
export function useDataMentionNavigate(
  repoBasePath: string,
  repoId: Id<"githubRepos"> | undefined,
) {
  const navigate = useNavigate();
  const convex = useConvex();
  const taskLinks = useChatTaskLinks();

  return async (entityId: string) => {
    const taskNumId = taskLinks?.taskNumId(entityId);
    if (taskLinks !== null && taskNumId !== undefined) {
      taskLinks.openTask(taskNumId);
      return;
    }
    if (repoId === undefined) return;
    const entity = await convex.query(api.mentions.getEntity, {
      id: entityId,
      repoId,
    });
    if (!entity) return;

    const segment =
      entity.numId !== undefined
        ? entityPathSegment({ numId: entity.numId })
        : null;
    if (!segment) return;

    if (entity.kind === "document") {
      navigate({
        to: `${repoBasePath}/docs/${segment}/${DOC_VIEWER_DEFAULT_TAB}`,
      });
      return;
    }
    if (entity.kind === "session") {
      navigate({ to: `${repoBasePath}/sessions/${segment}` });
      return;
    }
    if (entity.kind === "project") {
      navigate({ to: `${repoBasePath}/projects/${segment}` });
      return;
    }
    navigate({
      to:
        entity.sessionNumId !== undefined
          ? `${repoBasePath}/sessions/${entity.sessionNumId}`
          : `${repoBasePath}/quick-tasks/${segment}`,
    });
  };
}
