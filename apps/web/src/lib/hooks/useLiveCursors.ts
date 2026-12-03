import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import usePresence from "@convex-dev/presence/react";
import { z } from "zod";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  elementPath,
  elementUnderPoint,
  hoverTargetOf,
  isIgnoredForCursor,
  pointWithin,
  scrollRatio,
} from "@/lib/liveCursorAnchor";

const THROTTLE_MS = 150;
const MIN_MOVE_PCT = 0.25;
const CURSOR_ACTIVE_MS = 45_000;

export function cursorMovedEnough(
  last: { x: number; y: number } | null,
  next: { x: number; y: number },
): boolean {
  if (last === null) return true;
  return (
    Math.abs(next.x - last.x) >= MIN_MOVE_PCT ||
    Math.abs(next.y - last.y) >= MIN_MOVE_PCT
  );
}

const cursorPayloadSchema = z.object({
  x: z.number(),
  y: z.number(),
  anchor: z.string().optional(),
  ax: z.number().optional(),
  ay: z.number().optional(),
  hover: z.string().optional(),
  scrollPath: z.string().optional(),
  scrollRatio: z.number().optional(),
  click: z.boolean().optional(),
});

type CursorPayload = z.infer<typeof cursorPayloadSchema>;

const cursorDataSchema = cursorPayloadSchema.extend({
  firstName: z.string(),
  accentColor: z.string(),
  updatedAt: z.number(),
});

export type RemoteCursor = z.infer<typeof cursorDataSchema> & {
  userId: string;
};

function shouldSend(last: CursorPayload | null, next: CursorPayload): boolean {
  if (last === null || next.click === true) return true;
  return (
    cursorMovedEnough(last, next) ||
    last.anchor !== next.anchor ||
    last.hover !== next.hover ||
    last.scrollPath !== next.scrollPath ||
    last.scrollRatio !== next.scrollRatio
  );
}

function buildPayload(
  pointer: { clientX: number; clientY: number },
  scroll: { scrollPath: string; scrollRatio: number } | null,
  click: boolean,
): CursorPayload {
  const { clientX, clientY } = pointer;
  const target = elementUnderPoint(clientX, clientY);
  const hoverTarget = target === null ? null : hoverTargetOf(target);
  return {
    x: (clientX / window.innerWidth) * 100,
    y: (clientY / window.innerHeight) * 100,
    ...(target === null
      ? {}
      : { anchor: elementPath(target), ...pointWithin(target, clientX, clientY) }),
    ...(hoverTarget === null ? {} : { hover: elementPath(hoverTarget) }),
    ...scroll,
    ...(click ? { click: true } : {}),
  };
}

export function useLiveCursors(
  roomId: string,
  userId: Id<"users">,
): RemoteCursor[] {
  const presenceState = usePresence(api.presence, roomId, userId);
  const updateCursor = useMutation(api.presence.updateCursor);
  const lastSentAtRef = useRef(0);
  const lastPayloadRef = useRef<CursorPayload | null>(null);
  const pointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const scrollRef = useRef<{ scrollPath: string; scrollRatio: number } | null>(
    null,
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const hasRemoteOnline = Boolean(
    presenceState?.some((member) => member.userId !== userId && member.online),
  );

  /* eslint-disable no-effect/no-external-store-subscription --
     The "store" is the clock: a timer that only runs while the tab is visible
     and other people are online. There is no snapshot to subscribe to. */
  useEffect(() => {
    if (!hasRemoteOnline) return;
    let intervalId = 0;
    const start = () => {
      if (intervalId !== 0) return;
      intervalId = window.setInterval(
        () => setNow(Date.now()),
        CURSOR_ACTIVE_MS / 2,
      );
    };
    const stop = () => {
      if (intervalId === 0) return;
      window.clearInterval(intervalId);
      intervalId = 0;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        start();
        return;
      }
      stop();
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hasRemoteOnline]);
  /* eslint-enable no-effect/no-external-store-subscription */

  const flush = (click: boolean) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pointer = pointerRef.current;
    if (pointer === null) return;
    lastSentAtRef.current = Date.now();
    const payload = buildPayload(pointer, scrollRef.current, click);
    if (!shouldSend(lastPayloadRef.current, payload)) return;
    lastPayloadRef.current = payload;
    updateCursor({ roomId, ...payload }).catch(console.error);
  };

  const schedule = () => {
    if (Date.now() - lastSentAtRef.current >= THROTTLE_MS) {
      flush(false);
      return;
    }
    if (timerRef.current) return;
    timerRef.current = setTimeout(() => flush(false), THROTTLE_MS);
  };

  useEffect(() => {
    if (!hasRemoteOnline) return;

    let attached = false;

    const handleMouseMove = (e: MouseEvent) => {
      pointerRef.current = { clientX: e.clientX, clientY: e.clientY };
      schedule();
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerRef.current = { clientX: e.clientX, clientY: e.clientY };
      flush(true);
    };

    const handleScroll = (e: Event) => {
      const target =
        e.target instanceof Element ? e.target : document.documentElement;
      if (isIgnoredForCursor(target)) return;
      const ratio = scrollRatio(target);
      if (ratio === null) return;
      scrollRef.current = {
        scrollPath: elementPath(target),
        scrollRatio: ratio,
      };
      schedule();
    };

    const listen = (on: boolean) => {
      if (on) {
        window.addEventListener("mousemove", handleMouseMove);
        window.addEventListener("pointerdown", handlePointerDown, true);
        document.addEventListener("scroll", handleScroll, {
          capture: true,
          passive: true,
        });
        return;
      }
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("scroll", handleScroll, true);
    };

    const syncListeners = () => {
      const shouldAttach = document.visibilityState === "visible";
      if (shouldAttach !== attached) {
        listen(shouldAttach);
        attached = shouldAttach;
      }
    };

    syncListeners();
    document.addEventListener("visibilitychange", syncListeners);
    return () => {
      document.removeEventListener("visibilitychange", syncListeners);
      if (attached) listen(false);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [hasRemoteOnline, schedule, flush]);

  if (!presenceState) return [];
  const cursors: RemoteCursor[] = [];
  for (const member of presenceState) {
    if (member.userId === userId) continue;
    if (!member.online) continue;
    const parsed = cursorDataSchema.safeParse(member.data);
    if (!parsed.success) continue;
    if (now - parsed.data.updatedAt > CURSOR_ACTIVE_MS) continue;
    cursors.push({ ...parsed.data, userId: member.userId });
  }
  return cursors;
}
