import { useEffect } from "react";
import { usePromptInputController } from "@vvedantb/ui";
import { usePendingPreviewSnapshots } from "@/lib/contexts/PendingPreviewSnapshotsContext";

export function PendingSketchDrain() {
  const pending = usePendingPreviewSnapshots();
  const { attachments } = usePromptInputController();
  const sketchCount = pending?.sketchCount ?? 0;

  useEffect(() => {
    if (!pending || sketchCount === 0) return;
    const files = pending.takeSketches();
    if (files.length > 0) attachments.add(files);
  }, [pending, sketchCount, attachments]);

  return null;
}
