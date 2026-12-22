import { api } from "@eva/backend";
import { applyEvaAccent } from "@eva/shared/evaTheme";
import { lookupAccent, resolveCustomTheme, type AccentColor } from "@eva/shared/themeTokens";
import { configureTheme, palette } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { Fragment, useEffect, useSyncExternalStore, type ReactNode } from "react";

const KIT_PRIMARY = { ...palette.primary };
const KIT_PRIMARY_FOREGROUND = { ...palette.primaryForeground };

let painted: AccentColor = "zinc";
let version = 0;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function paintAccent(accentColor: AccentColor) {
  if (painted === accentColor) return;
  painted = accentColor;
  const colors = accentColor === "zinc" ? undefined : lookupAccent(accentColor);
  applyEvaAccent(colors === undefined ? undefined : { light: colors.light, dark: colors.dark });
  configureTheme({
    palette: {
      primary: colors === undefined ? KIT_PRIMARY : { light: colors.light.primary, dark: colors.dark.primary },
      primaryForeground:
        colors === undefined ? KIT_PRIMARY_FOREGROUND : { light: colors.light.foreground, dark: colors.dark.foreground },
    },
  });
  version += 1;
  for (const listener of listeners) listener();
}

export function CustomThemeSync() {
  const saved = useQuery(api.auth.getCustomTheme, {});
  const accentColor = saved === undefined ? undefined : resolveCustomTheme(saved ?? {}).accentColor;
  useEffect(() => {
    if (accentColor !== undefined) paintAccent(accentColor);
  }, [accentColor]);
  return null;
}

export function AccentRepaint({ children }: { children: ReactNode }) {
  const accentVersion = useSyncExternalStore(subscribe, () => version, () => version);
  return <Fragment key={accentVersion}>{children}</Fragment>;
}

export function useCustomAccent(): { accentColor: AccentColor; setAccent: (accentColor: AccentColor) => void } {
  const saved = useQuery(api.auth.getCustomTheme, {});
  const save = useMutation(api.auth.setCustomTheme).withOptimisticUpdate((store, args) => {
    store.setQuery(api.auth.getCustomTheme, {}, args.customTheme);
  });
  const current = saved ?? {};
  return {
    accentColor: resolveCustomTheme(current).accentColor,
    setAccent: (accentColor) => {
      paintAccent(accentColor);
      save({ customTheme: { ...current, accentColor } }).catch(() => toast.error("Couldn't save theme"));
    },
  };
}
