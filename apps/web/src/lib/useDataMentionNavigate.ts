import { useNavigate } from "@tanstack/react-router";
import { useConvex } from "convex/react";
import { api } from "@eva/backend";
import { useChatTaskLinks } from "@/lib/components/chat/ChatTaskLinkContext";
import { dataMentionPath } from "@/lib/dataMentionPath";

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
    const path = entity ? dataMentionPath(entity) : null;
    if (path) void navigate({ to: path });
  };
}
