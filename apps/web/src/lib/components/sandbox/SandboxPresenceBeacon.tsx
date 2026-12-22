import usePresence from "@convex-dev/presence/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { sandboxPresenceRoomId } from "@eva/shared";

export function SandboxPresenceBeacon({
  entityId,
  userId,
}: {
  entityId: string;
  userId: Id<"users">;
}) {
  usePresence(api.presence, sandboxPresenceRoomId(entityId), userId);
  return null;
}
