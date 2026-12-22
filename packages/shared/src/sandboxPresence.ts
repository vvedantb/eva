export function sandboxPresenceRoomId(entityId: string): string {
  return `sandbox:${entityId}`;
}

export const SANDBOX_ENGAGED_WINDOW_MS = 10 * 60_000;

export const SANDBOX_ENGAGEMENT_INPUT_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "touchstart",
  "scroll",
] as const;

export function isSandboxUserEngaged(input: {
  visible: boolean;
  lastInputAt: number;
  now: number;
}): boolean {
  return (
    input.visible && input.now - input.lastInputAt < SANDBOX_ENGAGED_WINDOW_MS
  );
}
