import type { PreviewPagePoint } from "./previewComments";

export interface PreviewAnnotationRef {
  pagePath: string;
  element: string;
}

export interface PreviewAnnotation extends PreviewAnnotationRef {
  selector?: string;
  path?: string;
  text?: string;
  point?: PreviewPagePoint;
  pageTitle?: string;
}

const SUFFIX_RE = /\n\n\[Annotated (<[^>\n]+>) on ([^\n]+)\]$/;

export function buildAnnotationDisplay(
  feedback: string,
  ref: PreviewAnnotationRef,
): string {
  return `${feedback.trim()}\n\n[Annotated ${ref.element} on ${ref.pagePath}]`;
}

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

export interface PreviewCommentDisplay {
  text: string;
  pagePath: string;
  pageTitle: string | undefined;
}

export function previewCommentDisplay(message: {
  content: string;
  annotation?: Pick<PreviewAnnotation, "pagePath" | "element" | "pageTitle">;
}): PreviewCommentDisplay | null {
  const parsed = parseAnnotationDisplay(message.content);
  const ref = message.annotation ?? parsed;
  if (!ref) return null;
  return {
    text: parsed?.feedback ?? message.content,
    pagePath: ref.pagePath,
    pageTitle: message.annotation?.pageTitle?.trim() || undefined,
  };
}
