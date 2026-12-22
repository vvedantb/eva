import { tokenizedToEditable } from "./mentionText";
import { stripReviewCommentBlocks } from "./reviewCommentBlocks";

export const QUEUE_PANEL_LABEL = "Queued";

export function queuePanelLabel({
  isExecuting,
  queuedCount,
  isSandboxActive,
  heldResetIn,
}: {
  isExecuting: boolean;
  queuedCount: number;
  isSandboxActive: boolean;
  heldResetIn?: string;
}): string | undefined {
  if (isExecuting || queuedCount === 0) return undefined;
  if (heldResetIn !== undefined)
    return `${QUEUE_PANEL_LABEL} · sends in ${heldResetIn}`;
  if (!isSandboxActive) return `${QUEUE_PANEL_LABEL} · sends when Eva wakes up`;
  return undefined;
}

export function queuedMessagePreview(content: string): string {
  const stripped = stripReviewCommentBlocks(content);
  const display = tokenizedToEditable(stripped.text).displayText;
  const count = stripped.reviewCommentCount;
  return count > 0
    ? `${display} · ${count} review comment${count === 1 ? "" : "s"}`
    : display;
}

export function moveQueuedId<T>(
  ids: readonly T[],
  id: T,
  toIndex: number,
): T[] {
  const rest = ids.filter((entry) => entry !== id);
  if (rest.length === ids.length) return [...ids];
  const at = Math.max(0, Math.min(toIndex, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

export function orderQueuedRows<Row extends { _id: string }>(
  rows: readonly Row[],
  orderedIds: readonly string[],
): Row[] {
  const byId = new Map<string, Row>(rows.map((row) => [row._id, row]));
  return orderedIds.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}
