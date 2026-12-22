const FOOTER_SEPARATOR = "\n---\n";

export function findFooterStart(body: string): number {
  const at = body.lastIndexOf(FOOTER_SEPARATOR);
  if (at !== -1) return at + 1;
  return body.startsWith(FOOTER_SEPARATOR.slice(1)) ? 0 : -1;
}

export function stripBlock(body: string, start: string, end: string): string {
  const from = body.indexOf(start);
  const to = body.indexOf(end);
  if (from === -1 || to === -1 || to < from) return body;
  const before = body.slice(0, from).trimEnd();
  const after = body.slice(to + end.length).trimStart();
  return after.length > 0 ? `${before}\n\n${after}` : before;
}

export function upsertBlockAboveFooter(
  body: string,
  start: string,
  end: string,
  content: string,
): string {
  const stripped = stripBlock(body, start, end);
  if (content.trim().length === 0) return stripped;
  const block = `${start}\n${content.trim()}\n${end}`;
  const footerAt = findFooterStart(stripped);
  if (footerAt === -1) {
    return stripped.trim().length > 0
      ? `${stripped.trimEnd()}\n\n${block}`
      : block;
  }
  const head = stripped.slice(0, footerAt).trimEnd();
  const footer = stripped.slice(footerAt);
  return head.length > 0
    ? `${head}\n\n${block}\n${footer}`
    : `${block}\n${footer}`;
}
