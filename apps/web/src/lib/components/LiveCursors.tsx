import { useEffect, useSyncExternalStore } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useLocation } from "@tanstack/react-router";
import {
  LiveCursor,
  LiveCursorPointer,
  LiveCursorBody,
  LiveCursorName,
} from "@vvedantb/ui";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { useLiveCursors, type RemoteCursor } from "@/lib/hooks/useLiveCursors";
import { useFollow } from "@/lib/contexts/FollowContext";
import { ACCENT_COLORS } from "@/lib/contexts/themeTokens";
import {
  CURSOR_IGNORE_ATTR,
  applyScrollRatio,
  resolveElementPath,
} from "@/lib/liveCursorAnchor";

const CURSOR_ROOM_PREFIX = "cursor:";

type AccentColorKey = keyof typeof ACCENT_COLORS;

function isAccentColorKey(value: string): value is AccentColorKey {
  return value in ACCENT_COLORS;
}

function accentToHex(accentColor: string): string {
  if (isAccentColorKey(accentColor)) {
    return ACCENT_COLORS[accentColor].preview;
  }
  return ACCENT_COLORS.zinc.preview;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function subscribeLayout(onChange: () => void) {
  window.addEventListener("resize", onChange);
  document.addEventListener("scroll", onChange, {
    capture: true,
    passive: true,
  });
  return () => {
    window.removeEventListener("resize", onChange);
    document.removeEventListener("scroll", onChange, true);
  };
}

/** Viewport box of the element at `path`, re-read on scroll and resize. */
function useElementBox(path: string | undefined): Box | null {
  const snapshot = useSyncExternalStore(subscribeLayout, () => {
    if (path === undefined) return "";
    const element = resolveElementPath(path);
    if (element === null) return "";
    const r = element.getBoundingClientRect();
    return `${r.left},${r.top},${r.width},${r.height}`;
  });
  if (snapshot === "") return null;
  const [left = 0, top = 0, width = 0, height = 0] = snapshot
    .split(",")
    .map(Number);
  return { left, top, width, height };
}

function RemoteCursorItem({ cursor }: { cursor: RemoteCursor }) {
  const hex = accentToHex(cursor.accentColor);
  const anchorBox = useElementBox(cursor.anchor);
  const hoverBox = useElementBox(cursor.hover);
  const left =
    anchorBox !== null && cursor.ax !== undefined
      ? anchorBox.left + cursor.ax * anchorBox.width
      : (cursor.x / 100) * window.innerWidth;
  const top =
    anchorBox !== null && cursor.ay !== undefined
      ? anchorBox.top + cursor.ay * anchorBox.height
      : (cursor.y / 100) * window.innerHeight;

  return (
    <>
      {hoverBox === null ? null : (
        <div
          className="absolute rounded-md border-2"
          style={{
            left: hoverBox.left - 2,
            top: hoverBox.top - 2,
            width: hoverBox.width + 4,
            height: hoverBox.height + 4,
            borderColor: hex,
          }}
        />
      )}
      <div
        className="absolute top-0 left-0 transition-transform duration-150 ease-linear"
        style={{ transform: `translate(${left}px, ${top}px)` }}
      >
        {cursor.click === true ? (
          <span
            key={cursor.updatedAt}
            className="live-cursor-click absolute top-0 left-0 size-6 rounded-full border-2"
            style={{ borderColor: hex }}
          />
        ) : null}
        <LiveCursor style={{ color: hex }}>
          <LiveCursorPointer />
          <LiveCursorBody
            className="text-white"
            style={{ backgroundColor: hex }}
          >
            <LiveCursorName data-pii>{cursor.firstName}</LiveCursorName>
          </LiveCursorBody>
        </LiveCursor>
      </div>
    </>
  );
}

/** While following, scroll the same container to the same depth as the teammate. */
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

  if (cursors.length === 0) return null;

  return (
    <div
      {...{ [CURSOR_IGNORE_ATTR]: "" }}
      className="pointer-events-none fixed inset-0 z-60"
    >
      {followed?.scrollPath !== undefined &&
      followed.scrollRatio !== undefined ? (
        <FollowScrollSync
          scrollPath={followed.scrollPath}
          ratio={followed.scrollRatio}
        />
      ) : null}
      {cursors.map((cursor) => (
        <RemoteCursorItem key={cursor.userId} cursor={cursor} />
      ))}
    </div>
  );
}
