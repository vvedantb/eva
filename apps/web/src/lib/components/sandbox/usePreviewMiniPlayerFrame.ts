import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useLocalStorage } from "usehooks-ts";
import { z } from "zod";
import {
  endPreviewGesture,
  setPreviewGesture,
  type PreviewGesture,
} from "./previewIframeHost";

const EDGE_GAP_PX = 8;
const DRAG_THRESHOLD_PX = 4;
const MIN_WIDTH_PX = 240;
const MIN_HEIGHT_PX = 150;

const frameSchema = z.object({
  right: z.number().finite(),
  bottom: z.number().finite(),
  width: z.number().finite().min(MIN_WIDTH_PX),
  height: z.number().finite().min(MIN_HEIGHT_PX),
});

export type PreviewMiniPlayerFrame = z.infer<typeof frameSchema>;

export interface MiniPlayerSlot {
  storageKey: string;
  defaultFrame: PreviewMiniPlayerFrame;
}

export const PREVIEW_SLOT: MiniPlayerSlot = {
  storageKey: "eva:preview-mini-player:frame",
  defaultFrame: { right: 16, bottom: 16, width: 400, height: 260 },
};

export const AGENT_BROWSER_SLOT: MiniPlayerSlot = {
  storageKey: "eva:agent-browser-window:frame",
  defaultFrame: { right: 72, bottom: 140, width: 400, height: 260 },
};

function frameDeserializer(fallback: PreviewMiniPlayerFrame) {
  return (raw: string): PreviewMiniPlayerFrame => {
    try {
      const parsed = frameSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : fallback;
    } catch {
      return fallback;
    }
  };
}

interface Viewport {
  width: number;
  height: number;
}

function currentViewport(): Viewport {
  const root = document.documentElement;
  return { width: root.clientWidth, height: root.clientHeight };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function clampFrame(
  frame: PreviewMiniPlayerFrame,
  viewport: Viewport,
): PreviewMiniPlayerFrame {
  const width = clampNumber(
    frame.width,
    MIN_WIDTH_PX,
    viewport.width - 2 * EDGE_GAP_PX,
  );
  const height = clampNumber(
    frame.height,
    MIN_HEIGHT_PX,
    viewport.height - 2 * EDGE_GAP_PX,
  );
  return {
    width,
    height,
    right: clampNumber(
      frame.right,
      EDGE_GAP_PX,
      viewport.width - width - EDGE_GAP_PX,
    ),
    bottom: clampNumber(
      frame.bottom,
      EDGE_GAP_PX,
      viewport.height - height - EDGE_GAP_PX,
    ),
  };
}

export function previewGestureOffsets(
  origin: PreviewMiniPlayerFrame,
  next: PreviewMiniPlayerFrame,
): Omit<PreviewGesture, "key"> {
  const dWidth = next.width - origin.width;
  const dHeight = next.height - origin.height;
  return {
    dx: origin.right - next.right - dWidth,
    dy: origin.bottom - next.bottom - dHeight,
    dWidth,
    dHeight,
  };
}

type Gesture = "move" | "resize";

interface GestureState {
  kind: Gesture;
  pointerId: number;
  startX: number;
  startY: number;
  origin: PreviewMiniPlayerFrame;
  viewport: Viewport;
  moved: boolean;
}

export interface PointerGestureHandlers {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
}

export interface PreviewMiniPlayerFrameApi {
  style: CSSProperties;
  moveHandlers: PointerGestureHandlers;
  resizeHandlers: PointerGestureHandlers;
  gesture: Gesture | null;
}

export function usePreviewMiniPlayerFrame(
  entryKey: string,
  slot: MiniPlayerSlot,
): PreviewMiniPlayerFrameApi {
  const [savedFrame, setSavedFrame] = useLocalStorage<PreviewMiniPlayerFrame>(
    slot.storageKey,
    slot.defaultFrame,
    { deserializer: frameDeserializer(slot.defaultFrame) },
  );
  const [live, setLive] = useState<{
    kind: Gesture;
    frame: PreviewMiniPlayerFrame;
  } | null>(null);
  const gestureRef = useRef<GestureState | null>(null);

  const frame = live?.frame ?? savedFrame;

  const publish = (
    next: PreviewMiniPlayerFrame,
    origin: PreviewMiniPlayerFrame,
  ) => {
    setPreviewGesture({
      key: entryKey,
      ...previewGestureOffsets(origin, next),
    });
  };

  const start = (kind: Gesture) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const viewport = currentViewport();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      kind,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: clampFrame(savedFrame, viewport),
      viewport,
      moved: false,
    };
    setPreviewGesture({ key: entryKey, dx: 0, dy: 0, dWidth: 0, dHeight: 0 });
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const state = gestureRef.current;
    if (state === null || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    state.moved = true;
    const { kind, origin, viewport } = state;
    if (kind === "move") {
      const moved = clampFrame(
        { ...origin, right: origin.right - dx, bottom: origin.bottom - dy },
        viewport,
      );
      setLive({ kind, frame: moved });
      publish(moved, origin);
      return;
    }
    const right = Math.max(origin.right - dx, EDGE_GAP_PX);
    const bottom = Math.max(origin.bottom - dy, EDGE_GAP_PX);
    const resized = clampFrame(
      {
        right,
        bottom,
        width: origin.width + (origin.right - right),
        height: origin.height + (origin.bottom - bottom),
      },
      viewport,
    );
    setLive({ kind, frame: resized });
    publish(resized, origin);
  };

  const end = (event: PointerEvent<HTMLElement>) => {
    const state = gestureRef.current;
    if (state === null || state.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    endPreviewGesture();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!state.moved) return;
    if (live !== null) setSavedFrame(live.frame);
    setLive(null);
  };

  const gestureHandlers = (kind: Gesture): PointerGestureHandlers => ({
    onPointerDown: start(kind),
    onPointerMove,
    onPointerUp: end,
    onPointerCancel: end,
  });

  const maxSize = `calc(100% - ${2 * EDGE_GAP_PX}px)`;
  return {
    style: {
      width: `min(${frame.width}px, ${maxSize})`,
      height: `min(${frame.height}px, ${maxSize})`,
      right: `clamp(${EDGE_GAP_PX}px, ${frame.right}px, calc(100% - ${frame.width + EDGE_GAP_PX}px))`,
      bottom: `clamp(calc(${EDGE_GAP_PX}px + env(safe-area-inset-bottom)), ${frame.bottom}px, calc(100% - ${frame.height + EDGE_GAP_PX}px))`,
    },
    moveHandlers: gestureHandlers("move"),
    resizeHandlers: gestureHandlers("resize"),
    gesture: live?.kind ?? null,
  };
}
