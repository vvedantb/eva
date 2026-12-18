export const TITLE_REGENERATION_STALE_MS = 2 * 60 * 1000;

export function isTitleRegenerating(
  titleRegeneration: { startedAt: number } | undefined,
  now: number,
): boolean {
  if (!titleRegeneration) return false;
  return now - titleRegeneration.startedAt < TITLE_REGENERATION_STALE_MS;
}
