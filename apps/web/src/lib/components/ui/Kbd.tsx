import { useShortcutBinding } from "@/lib/hotkeys/useShortcut";
import {
  deriveSlotHotkey,
  shortcutDef,
  type ShortcutId,
} from "@/lib/hotkeys/registry";
import { Kbd } from "./KeyCap";

/**
 * A key cap for a registered shortcut, following the user's own binding. Use
 * this for every inline hint so nothing can drift out of sync with the
 * registration the way the rail's hardcoded `⌘1…⌘9` badges once did.
 *
 * `slot` picks one entry out of a slotted shortcut (the rail's jump-to-app
 * range); it is ignored by every other id.
 */
export function ShortcutKbd({
  id,
  slot,
  className,
}: {
  id: ShortcutId;
  slot?: number;
  className?: string;
}) {
  const binding = useShortcutBinding(id);
  const resolved =
    slot === undefined || shortcutDef(id).slots === undefined
      ? binding
      : deriveSlotHotkey(binding, slot);

  if (resolved === null) return null;
  return <Kbd hotkey={resolved} className={className} />;
}
