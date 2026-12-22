import { AnimatePresence, m } from "motion/react";
import { IconPictureInPicture } from "@tabler/icons-react";
import { Button, tokenTransition } from "@vvedantb/ui";
import { closePreviewMiniPlayer } from "@/lib/components/sandbox/previewMiniPlayerStore";

export function PreviewFloatingPlaceholder() {
  return (
    <AnimatePresence>
      <m.div
        key="preview-floating-placeholder"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={tokenTransition.fast}
        className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground"
      >
        <IconPictureInPicture className="size-12 opacity-50" />
        <p className="text-sm">Preview is floating</p>
        <Button size="sm" variant="secondary" onClick={closePreviewMiniPlayer}>
          Bring back
        </Button>
      </m.div>
    </AnimatePresence>
  );
}
