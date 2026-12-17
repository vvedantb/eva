import { createContext, useContext, type ReactNode } from "react";
import {
  openPreviewCommentPage,
  type PreviewCommentPage,
} from "@/lib/components/sandbox/previewCommentPage";

type ShowPreview = (takenByShownPreview: boolean) => void;

const OpenPreviewPageContext = createContext<ShowPreview | null>(null);

export function OpenPreviewPageProvider({
  children,
  onShowPreview,
}: {
  children: ReactNode;
  onShowPreview?: ShowPreview;
}) {
  return (
    <OpenPreviewPageContext value={onShowPreview ?? null}>
      {children}
    </OpenPreviewPageContext>
  );
}

/**
 * Opens a preview comment's page in this surface's preview. Undefined outside
 * a sandbox surface (Manager Ave, docs), where the chip is plain text.
 */
export function useOpenPreviewPage():
  | ((page: PreviewCommentPage) => void)
  | undefined {
  const showPreview = useContext(OpenPreviewPageContext);
  if (!showPreview) return undefined;
  return (page) => showPreview(openPreviewCommentPage(page));
}
