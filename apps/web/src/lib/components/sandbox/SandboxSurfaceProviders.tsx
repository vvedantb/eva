import type { ReactNode } from "react";
import { OpenSandboxFileProvider } from "@/lib/contexts/OpenSandboxFileContext";
import { OpenPreviewPageProvider } from "@/lib/contexts/OpenPreviewPageContext";
import { PendingPreviewSnapshotsProvider } from "@/lib/contexts/PendingPreviewSnapshotsContext";
import { PendingReviewCommentsProvider } from "@/lib/contexts/PendingReviewCommentsContext";
import { PendingWebMcpProvider } from "@/lib/contexts/PendingWebMcpContext";
import { PreviewViewportProvider } from "@/lib/contexts/PreviewViewportContext";

export function SandboxSurfaceProviders({
  onOpenFile,
  onOpenDiffsTab,
  onShowPreview,
  children,
}: {
  onOpenFile?: (path: string) => void;
  onOpenDiffsTab: () => void;
  onShowPreview?: (taken: boolean) => void;
  children: ReactNode;
}) {
  return (
    <PendingReviewCommentsProvider onOpenDiffsTab={onOpenDiffsTab}>
      <PendingPreviewSnapshotsProvider>
        <PendingWebMcpProvider>
          <PreviewViewportProvider>
            <OpenSandboxFileProvider onOpenFile={onOpenFile}>
              <OpenPreviewPageProvider onShowPreview={onShowPreview}>
                {children}
              </OpenPreviewPageProvider>
            </OpenSandboxFileProvider>
          </PreviewViewportProvider>
        </PendingWebMcpProvider>
      </PendingPreviewSnapshotsProvider>
    </PendingReviewCommentsProvider>
  );
}
