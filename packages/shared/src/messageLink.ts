export const MESSAGE_LINK_PARAM = "message";
export const PREVIEW_COMMENT_LINK_PARAM = "comment";
export const REPLY_THREAD_LINK_PARAM = "thread";
export const THREAD_REPLY_LINK_PARAM = "reply";

const PATH_BASE = "http://eva.invalid";

function hrefWithParams(href: string, params: Record<string, string | undefined>): string {
  const url = new URL(href, PATH_BASE);
  for (const [param, value] of Object.entries(params)) {
    if (value === undefined) url.searchParams.delete(param);
    else url.searchParams.set(param, value);
  }
  return url.origin === PATH_BASE ? `${url.pathname}${url.search}${url.hash}` : url.href;
}

export function messageLinkHref(href: string, messageId: string): string {
  return hrefWithParams(href, { [MESSAGE_LINK_PARAM]: messageId });
}

/**
 * Opens the chat's Replies tab on this thread, scrolled to `replyId` when
 * given; `href` must already be on that tab.
 */
export function replyThreadLinkHref(href: string, rootId: string, replyId?: string): string {
  return hrefWithParams(href, {
    [REPLY_THREAD_LINK_PARAM]: rootId,
    [THREAD_REPLY_LINK_PARAM]: replyId,
  });
}

/**
 * Opens the Preview tab's comments drawer on the comment's thread, scrolled to
 * `replyId` when given. It also names the comment as the chat's linked
 * message, so the chat beside the preview shows it while the preview is
 * asleep or still loading.
 */
export function previewCommentLinkHref(
  previewHref: string,
  commentId: string,
  replyId?: string,
): string {
  return hrefWithParams(previewHref, {
    [PREVIEW_COMMENT_LINK_PARAM]: commentId,
    [MESSAGE_LINK_PARAM]: commentId,
    [THREAD_REPLY_LINK_PARAM]: replyId,
  });
}
