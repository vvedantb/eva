import { useShortcutBinding } from "@/lib/hotkeys/useShortcut";
import {
  deriveSlotHotkey,
  shortcutDef,
  type ShortcutId,
} from "@/lib/hotkeys/registry";
import { Kbd } from "./KeyCap";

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
