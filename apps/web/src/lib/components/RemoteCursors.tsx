import { useSyncExternalStore } from "react";
import {
  LiveCursor,
  LiveCursorPointer,
  LiveCursorBody,
  LiveCursorName,
} from "@vvedantb/ui";
import type { RemoteCursor } from "@/lib/hooks/useLiveCursors";
import { CURSOR_IGNORE_ATTR, resolveElementPath } from "@/lib/liveCursorAnchor";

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
          className="absolute rounded-control border-2"
          style={{
            left: hoverBox.left - 2,
            top: hoverBox.top - 2,
            width: hoverBox.width + 4,
            height: hoverBox.height + 4,
            borderColor: cursor.color,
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
            style={{ borderColor: cursor.color }}
          />
        ) : null}
        <LiveCursor style={{ color: cursor.color }}>
          <LiveCursorPointer />
          <LiveCursorBody
            className="text-white"
            style={{ backgroundColor: cursor.color }}
          >
            <LiveCursorName data-pii>{cursor.firstName}</LiveCursorName>
          </LiveCursorBody>
        </LiveCursor>
      </div>
    </>
  );
}

/** Other people's cursors over the current page: Eva's own pages and the direct preview link. */
export function RemoteCursors({ cursors }: { cursors: RemoteCursor[] }) {
  if (cursors.length === 0) return null;
  return (
    <div
      {...{ [CURSOR_IGNORE_ATTR]: "" }}
      className="pointer-events-none fixed inset-0 z-60"
    >
      {cursors.map((cursor) => (
        <RemoteCursorItem key={cursor.userId} cursor={cursor} />
      ))}
    </div>
  );
}
