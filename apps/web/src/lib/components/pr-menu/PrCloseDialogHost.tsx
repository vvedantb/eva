import { Suspense } from "react";
import { lazyWithPreload } from "@/lib/lazyWithPreload";
import { requestPrClose, usePrCloseRequest } from "./prCloseRequest";
import { useClosePullRequest } from "./useClosePullRequest";

const PrCloseDialog = lazyWithPreload(() =>
  import("@/lib/components/reviews/_components/PrCloseDialog").then(
    (m) => m.PrCloseDialog,
  ),
);

/** Fetch the dialog chunk on hover, so it opens without a delay. */
export function preloadPrCloseDialog(): void {
  void PrCloseDialog.preload();
}

/**
 * The one confirmation dialog behind "Close without merging" in every PR menu.
 * Mounted once at the root because a menu's content unmounts as soon as an
 * item is chosen.
 */
export function PrCloseDialogHost() {
  const target = usePrCloseRequest();
  const { close, closing } = useClosePullRequest();

  if (target === null) return null;
  return (
    <Suspense fallback={null}>
      <PrCloseDialog
        prNumber={target.prNumber}
        open
        onOpenChange={(open) => {
          if (!open && !closing) requestPrClose(null);
        }}
        onConfirm={() => {
          void close(target).then((closed) => {
            if (closed) requestPrClose(null);
          });
        }}
        closing={closing}
      />
    </Suspense>
  );
}
