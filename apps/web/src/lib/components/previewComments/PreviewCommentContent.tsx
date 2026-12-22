import type { ReactNode } from "react";

/**
 * A preview comment's content in the one order every surface uses: its page,
 * its text, then its snapshot and files. Chat bubbles and comment cards both
 * render through this, so the order cannot drift.
 */
export function PreviewCommentContent({
  page,
  text,
  attachments,
}: {
  page?: ReactNode;
  text: ReactNode;
  attachments: ReactNode;
}) {
  return (
    <>
      {page}
      {text}
      {attachments}
    </>
  );
}
