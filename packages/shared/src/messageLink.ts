export const MESSAGE_LINK_PARAM = "message";
export const PREVIEW_COMMENT_LINK_PARAM = "comment";
export const REPLY_THREAD_LINK_PARAM = "thread";

const PATH_BASE = "http://eva.invalid";

function hrefWithParam(href: string, param: string, value: string): string {
  const url = new URL(href, PATH_BASE);
  url.searchParams.set(param, value);
  return url.origin === PATH_BASE ? `${url.pathname}${url.search}${url.hash}` : url.href;
}

export function messageLinkHref(href: string, messageId: string): string {
  return hrefWithParam(href, MESSAGE_LINK_PARAM, messageId);
}

/** Opens the chat's Replies tab on this thread; `href` must already be on that tab. */
export function replyThreadLinkHref(href: string, rootId: string): string {
  return hrefWithParam(href, REPLY_THREAD_LINK_PARAM, rootId);
}

/** Opens the preview's comments drawer on this comment's thread. */
export function previewCommentLinkHref(previewHref: string, commentId: string): string {
  return hrefWithParam(previewHref, PREVIEW_COMMENT_LINK_PARAM, commentId);
}
