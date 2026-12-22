export function draftsAfterRemove<T extends { _id: string }>(
  rows: readonly T[],
  removedId: T["_id"],
): T[] {
  return rows.filter((row) => row._id !== removedId);
}

export function draftCountAfterRemove(count: number): number {
  return Math.max(0, count - 1);
}

export function draftPrompt(draft: {
  title: string;
  description?: string;
}): string {
  return draft.description || draft.title;
}
