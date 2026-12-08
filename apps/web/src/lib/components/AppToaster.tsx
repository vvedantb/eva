import { useEffect } from "react";
import { ThemedToaster } from "@/lib/components/ThemeModeProvider";
import { undoLatestToast } from "@/lib/utils/undoToast";

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest("input, textarea, select") !== null)
  );
}

/**
 * Global toast host, pinned to the top-right corner. Ctrl/Cmd+Z runs the
 * newest toast Undo.
 */
export function AppToaster() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.shiftKey || event.altKey) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      if (undoLatestToast(isEditableTarget(event.target))) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return <ThemedToaster position="top-right" />;
}
