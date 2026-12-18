export const MESSAGE_LINK_PARAM = "message";

const PATH_BASE = "http://eva.invalid";

export function messageLinkHref(href: string, messageId: string): string {
  const url = new URL(href, PATH_BASE);
  url.searchParams.set(MESSAGE_LINK_PARAM, messageId);
  return url.origin === PATH_BASE ? `${url.pathname}${url.search}${url.hash}` : url.href;
}
