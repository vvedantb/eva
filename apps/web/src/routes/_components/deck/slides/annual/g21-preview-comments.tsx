import { Accent } from "../../_components/DeckPrimitives";
import { FeatureRows } from "../_parts/FeatureRows";
import type { Feature } from "../_parts/FeatureRows";

/**
 * internal/changelog/2026-11-26 and 2026-11-27: the preview comments drawer,
 * resolve and reopen, the toolbar moved into the page, and Comments with
 * "Send to Eva" on a direct sandbox link. Suggested by Zuza.
 */
export const PREVIEW_COMMENT_ROWS: readonly (readonly Feature[])[] = [
  [
    {
      name: "A toolbar on the page",
      line: "Select element, Comments, Freeze, Sketch and Screenshot",
    },
    {
      name: "A comments drawer",
      line: "Every comment by page, with Eva's reply beside it",
    },
  ],
  [
    {
      name: "Resolve and reopen",
      line: "Anyone in the chat can; the badge counts open comments",
    },
    {
      name: "On a shared link too",
      line: "Comment and send to Eva from a direct sandbox link",
    },
  ],
];

export function AnnualPreviewComments() {
  return (
    <FeatureRows
      title={
        <>
          Comments on the <Accent>live preview</Accent>
        </>
      }
      rows={PREVIEW_COMMENT_ROWS}
      columns={2}
      lesson={
        <>
          Feedback right <Accent>where you see it</Accent>
        </>
      }
    />
  );
}
