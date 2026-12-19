import type { UnreadOf } from "@eva/shared";
import { useState } from "react";

/**
 * `UnreadOf` for a sidebar list beside the open chat. The open row keeps the
 * unread state it had when it opened: opening it, and each reply you watch,
 * marks it read, and its row must not move under you. It takes its live state
 * once another chat (or no chat) is open. `open` is undefined while no row of
 * this list is open or the list is loading.
 */
export function useOpenChatUnread(
  open: { _id: string; hasUnread: boolean } | undefined,
): UnreadOf {
  const [opened, setOpened] = useState<{ id: string; unread: boolean } | null>(null);
  if (open === undefined) {
    if (opened !== null) setOpened(null);
  } else if (opened?.id !== open._id) {
    setOpened({ id: open._id, unread: open.hasUnread });
  }
  return (row) => (opened !== null && row._id === opened.id ? opened.unread : row.hasUnread);
}
