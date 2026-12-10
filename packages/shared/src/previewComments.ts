/** A preview annotation as the list shows it: queued until sent, then a message that can be resolved. */
export type PreviewCommentLike = { pagePath: string } & ({ kind: "queued" } | { kind: "message"; resolved?: object });

/** A preview path without its query, hash or trailing slash: the page comments group under. */
export function previewPagePathname(path: string): string {
  const pathname = path.split(/[?#]/)[0] ?? "/";
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

/** Done: someone marked it resolved. Queued comments are always open. */
export function isPreviewCommentResolved(comment: PreviewCommentLike): boolean {
  return comment.kind === "message" && comment.resolved !== undefined;
}

/** Comments grouped by their page, in first-seen order. */
export function groupPreviewCommentsByPage<T extends PreviewCommentLike>(comments: readonly T[]): { pagePath: string; comments: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const comment of comments) {
    const key = previewPagePathname(comment.pagePath);
    const group = groups.get(key);
    if (group) group.push(comment);
    else groups.set(key, [comment]);
  }
  return [...groups].map(([pagePath, group]) => ({ pagePath, comments: group }));
}

/** The web comments drawer and card copy. */
export const PREVIEW_COMMENTS_COPY = {
  title: "Comments",
  selectElement: "Select element",
  noResolved: "No resolved comments.",
  noOpenOnPage: "No open comments on this page. Use Select element to add one.",
  noOpen: "No open comments. Use Select element to add one.",
  queued: "Queued, sends when Eva finishes",
  working: "Working…",
  resolve: "Resolve",
  reopen: "Reopen",
  viewInChat: "View in chat",
  resolveFailed: "Could not resolve the comment",
  reopenFailed: "Could not reopen the comment",
};
