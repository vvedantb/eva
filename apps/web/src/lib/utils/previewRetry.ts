export function previewRetryDelay(misses: number): number {
  return Math.min(250 * 2 ** misses, 3_000);
}
