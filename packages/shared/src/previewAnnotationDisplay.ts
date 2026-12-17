import { showsPreviewElementInfo, type PreviewPagePoint } from "./previewComments";

/** Where an annotation points; stored on its chat row as `annotation`. */
export interface PreviewAnnotationRef {
  pagePath: string;
  element: string;
}

/**
 * The full ref a new annotation is sent with: its pin anchor
 * (`PreviewCommentAnchor`) and page title. The backfill has no selector; older
 * comments have no path or point.
 */
export interface PreviewAnnotation extends PreviewAnnotationRef {
  selector?: string;
  path?: string;
  text?: string;
  point?: PreviewPagePoint;
  pageTitle?: string;
}

const SUFFIX_RE = /\n\n\[Annotated (<[^>\n]+>) on ([^\n]+)\]$/;

/** Compact chat-display text for an annotation submission. */
export function buildAnnotationDisplay(
  feedback: string,
  ref: PreviewAnnotationRef,
): string {
  return `${feedback.trim()}\n\n[Annotated ${ref.element} on ${ref.pagePath}]`;
}

/** Reads `buildAnnotationDisplay` output back; null for any other text. */
export function parseAnnotationDisplay(
  content: string,
): (PreviewAnnotationRef & { feedback: string }) | null {
  const match = SUFFIX_RE.exec(content);
  if (!match) return null;
  const [, element, pagePath] = match;
  if (!element || !pagePath) return null;
  const feedback = content.slice(0, match.index).trim();
  if (!feedback) return null;
  return { feedback, element, pagePath };
}

/**
 * A preview comment as its chat bubble shows it: the note, its page, and its
 * element, null when the comment has a screenshot (`showsPreviewElementInfo`).
 */
export interface PreviewCommentDisplay {
  text: string;
  pagePath: string;
  element: string | null;
}

/**
 * A chat message read as a preview comment, for web and phone bubbles: the
 * person's note without the `[Annotated …]` suffix, plus the page and element.
 * The stored `annotation` wins over the suffix. Null for any other message.
 * Rendering only: the stored text stays as the agent saw it.
 */
export function previewCommentDisplay(message: {
  content: string;
  annotation?: PreviewAnnotationRef;
  annotationSnapshotUrl?: string;
}): PreviewCommentDisplay | null {
  const parsed = parseAnnotationDisplay(message.content);
  const ref = message.annotation ?? parsed;
  if (!ref) return null;
  return {
    text: parsed?.feedback ?? message.content,
    pagePath: ref.pagePath,
    element: showsPreviewElementInfo(message.annotationSnapshotUrl)
      ? ref.element
      : null,
  };
}
