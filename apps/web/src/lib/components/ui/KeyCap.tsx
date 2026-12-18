import { cn } from "@vvedantb/ui";
import { formatForDisplay, type Hotkey } from "@tanstack/react-hotkeys";

const KBD_CLASS =
  "rounded bg-surface-secondary px-1 py-0.5 font-mono text-3xs text-muted-foreground";

/**
 * One key cap. Renders the platform's own notation — `⌘⇧B` on macOS,
 * `Ctrl+Shift+B` elsewhere — so hints match what the user actually presses.
 */
export function Kbd({
  hotkey,
  className,
}: {
  hotkey: Hotkey;
  className?: string;
}) {
  return (
    <kbd className={cn(KBD_CLASS, className)}>{formatForDisplay(hotkey)}</kbd>
  );
}
