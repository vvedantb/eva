/**
 * Opens a preview comment's page from its chip in chat. The preview panel that
 * is shown registers a handler while it can navigate; it takes the comments of
 * its chat (`owns`). A request no shown panel takes waits, for at most
 * `WAIT_MS`, for the panel the surface switches to next.
 */
export interface PreviewCommentPage {
  messageId: string;
  pagePath: string;
}

interface PreviewPageHandler {
  owns: (messageId: string) => boolean;
  open: (pagePath: string) => void;
}

type Waiting =
  | { kind: "none" }
  | { kind: "waiting"; page: PreviewCommentPage; since: number };

const WAIT_MS = 60_000;
const handlers = new Set<PreviewPageHandler>();
let waiting: Waiting = { kind: "none" };

/** True when a shown preview opened the page now; false when it waits. */
export function openPreviewCommentPage(page: PreviewCommentPage): boolean {
  for (const handler of handlers) {
    if (!handler.owns(page.messageId)) continue;
    waiting = { kind: "none" };
    handler.open(page.pagePath);
    return true;
  }
  waiting = { kind: "waiting", page, since: Date.now() };
  return false;
}

/** Registers a shown preview; it takes a waiting request it owns at once. */
export function registerPreviewPageHandler(
  handler: PreviewPageHandler,
): () => void {
  handlers.add(handler);
  if (
    waiting.kind === "waiting" &&
    Date.now() - waiting.since < WAIT_MS &&
    handler.owns(waiting.page.messageId)
  ) {
    const { pagePath } = waiting.page;
    waiting = { kind: "none" };
    handler.open(pagePath);
  }
  return () => {
    handlers.delete(handler);
  };
}
