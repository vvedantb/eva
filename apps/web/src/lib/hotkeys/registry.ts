import { validateHotkey, type Hotkey } from "@tanstack/react-hotkeys";
import {
  SHORTCUT_DEFS,
  SHORTCUT_IDS,
  SHORTCUT_SECTIONS,
  shortcutDef,
  type ShortcutDef,
  type ShortcutId,
} from "@eva/backend";

export { SHORTCUT_DEFS, SHORTCUT_IDS, SHORTCUT_SECTIONS, shortcutDef };
export type { ShortcutDef, ShortcutId };

function isHotkey(value: string): value is Hotkey {
  return validateHotkey(value).valid;
}

export function resolveBinding(
  id: ShortcutId,
  overrides: Record<string, string> | undefined,
): Hotkey {
  const override = overrides?.[id];
  if (override !== undefined && isHotkey(override)) return override;
  return SHORTCUT_DEFS[id].defaultHotkey;
}

export function slotDigitOf(hotkey: Hotkey): number | null {
  const digit = Number(hotkey.slice(-1));
  if (!Number.isInteger(digit) || digit < 1 || digit > 9) return null;
  return digit;
}

export function deriveSlotHotkey(base: Hotkey, slot: number): Hotkey | null {
  if (slotDigitOf(base) === null) return null;
  const candidate = `${base.slice(0, -1)}${slot}`;
  return isHotkey(candidate) ? candidate : null;
}
