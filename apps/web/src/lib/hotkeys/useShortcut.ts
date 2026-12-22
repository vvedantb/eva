import { createContext, useContext } from "react";
import {
  useHotkey,
  type Hotkey,
  type HotkeyCallback,
  type UseHotkeyOptions,
} from "@tanstack/react-hotkeys";
import { resolveBinding, type ShortcutId } from "@/lib/hotkeys/registry";

interface ShortcutsContextValue {
  overrides: Record<string, string>;
}

export const ShortcutsStateContext =
  createContext<ShortcutsContextValue | null>(null);

export const EMPTY_SHORTCUT_OVERRIDES: Record<string, string> = {};

function useOverrides(): Record<string, string> {
  const ctx = useContext(ShortcutsStateContext);
  return ctx?.overrides ?? EMPTY_SHORTCUT_OVERRIDES;
}

export function useShortcutBinding(id: ShortcutId): Hotkey {
  return resolveBinding(id, useOverrides());
}

export function useShortcut(
  id: ShortcutId,
  callback: HotkeyCallback,
  options?: UseHotkeyOptions,
) {
  useHotkey(useShortcutBinding(id), callback, options);
}
