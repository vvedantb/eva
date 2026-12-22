export const AUTO_WAKE_COOLDOWN_MS = 60_000;

const lastAutoWakeAt = new Map<string, number>();

export function shouldFireAutoWake(key: string, now: number): boolean {
  const last = lastAutoWakeAt.get(key);
  if (last !== undefined && now - last < AUTO_WAKE_COOLDOWN_MS) return false;
  lastAutoWakeAt.set(key, now);
  return true;
}

export function resetAutoWakeHistory(): void {
  lastAutoWakeAt.clear();
}
