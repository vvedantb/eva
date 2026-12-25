import { useEffect } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useLocation } from "@tanstack/react-router";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { RemoteCursors } from "@/lib/components/RemoteCursors";
import { useLiveCursors } from "@/lib/hooks/useLiveCursors";
import { useFollow } from "@/lib/contexts/FollowContext";
import { applyScrollRatio, resolveElementPath } from "@/lib/liveCursorAnchor";

const CURSOR_ROOM_PREFIX = "cursor:";

function FollowScrollSync({
  scrollPath,
  ratio,
}: {
  scrollPath: string;
  ratio: number;
}) {
  useEffect(() => {
    const element = resolveElementPath(scrollPath);
    if (element !== null) applyScrollRatio(element, ratio);
  }, [scrollPath, ratio]);
  return null;
}

export function LiveCursors() {
  const userId = useQuery(api.auth.me);
  const { pathname } = useLocation();

  if (!userId) return null;

  return <LiveCursorsInner userId={userId} pathname={pathname} />;
}

function LiveCursorsInner({
  userId,
  pathname,
}: {
  userId: Id<"users">;
  pathname: string;
}) {
  const roomId = `${CURSOR_ROOM_PREFIX}${pathname}`;
  const cursors = useLiveCursors(roomId, userId);
  const { following } = useFollow();
  const followed = cursors.find((c) => c.userId === following?.userId);

  return (
    <>
      {followed?.scrollPath !== undefined &&
      followed.scrollRatio !== undefined ? (
        <FollowScrollSync
          scrollPath={followed.scrollPath}
          ratio={followed.scrollRatio}
        />
      ) : null}
      <RemoteCursors cursors={cursors} />
    </>
  );
}
