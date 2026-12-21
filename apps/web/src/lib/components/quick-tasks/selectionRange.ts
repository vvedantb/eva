export interface SelectionToggleOptions<T> {
  range?: boolean;
  orderedIds?: ReadonlyArray<T>;
}

export function rangeBetween<T>(
  orderedIds: ReadonlyArray<T>,
  anchorId: T | null,
  targetId: T,
): T[] {
  if (anchorId === null) return [targetId];
  const anchorIndex = orderedIds.indexOf(anchorId);
  const targetIndex = orderedIds.indexOf(targetId);
  if (anchorIndex === -1 || targetIndex === -1) return [targetId];
  const start = Math.min(anchorIndex, targetIndex);
  const end = Math.max(anchorIndex, targetIndex);
  return orderedIds.slice(start, end + 1);
}
