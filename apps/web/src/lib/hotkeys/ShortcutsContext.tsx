import type { ReactNode } from "react";
import { useQuery } from "convex/react";
import { api } from "@eva/backend";
import {
  EMPTY_SHORTCUT_OVERRIDES,
  ShortcutsStateContext,
} from "@/lib/hotkeys/useShortcut";

export function ShortcutsProvider({ children }: { children: ReactNode }) {
  const overrides = useQuery(api.auth.getShortcutOverrides);

  return (
    <ShortcutsStateContext.Provider
      value={{ overrides: overrides ?? EMPTY_SHORTCUT_OVERRIDES }}
    >
      {children}
    </ShortcutsStateContext.Provider>
  );
}
