import { useRef, type RefObject } from "react";
import { isEditorValueEmpty } from "@/lib/components/mentions";
import {
  draftExceedsPillWidth,
  editorOverflowsHorizontally,
  isComposerCompact,
  readEditorInnerWidth,
} from "@/lib/components/chat/_components/composerCompact";

export function useComposerCompact({
  value,
  fileCount,
}: {
  value: string;
  fileCount: number;
}): { chromeRef: RefObject<HTMLDivElement | null>; compact: boolean } {
  "use no memo";
  const chromeRef = useRef<HTMLDivElement>(null);
  const pillWidthRef = useRef(0);
  const wasCompactRef = useRef(true);

  const needsMeasure = fileCount === 0 && !isEditorValueEmpty(value);
  const editorNode = needsMeasure
    ? chromeRef.current?.querySelector("[data-slot=input-group-control]")
    : null;
  const editor = editorNode instanceof HTMLElement ? editorNode : null;
  if (editor && wasCompactRef.current) {
    const inner = readEditorInnerWidth(editor);
    if (inner > 0) pillWidthRef.current = inner;
  }
  const exceedsPill =
    editor !== null &&
    ((wasCompactRef.current && editorOverflowsHorizontally(editor)) ||
      draftExceedsPillWidth(
        value,
        pillWidthRef.current,
        getComputedStyle(editor).font,
      ));
  const compact = isComposerCompact({ value, fileCount, exceedsPill });
  wasCompactRef.current = compact;

  return { chromeRef, compact };
}
