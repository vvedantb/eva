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
