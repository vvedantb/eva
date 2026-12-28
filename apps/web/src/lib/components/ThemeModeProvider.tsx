import { useEffect, useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useConvexAuth, useMutation } from "convex/react";
import {
  createThemeProvider,
  createThemedToaster,
  neutralThemePreset,
} from "@vvedantb/ui";
import { api } from "@eva/backend";
import { isThemeMode, themeAppearance } from "@eva/shared";
import {
  ThemeModeContext,
  appearanceToResolvedTheme,
  type ThemeMode,
} from "@/lib/hooks/useThemeMode";
import {
  readThemeHintSeed,
  writeThemeAppearanceHint,
} from "@/lib/contexts/themeHint";
import { catchMutationError } from "@/lib/utils/mutationToast";

const themeKit = createThemeProvider();

export const ThemedToaster = createThemedToaster(themeKit.useTheme);

function readInitialTheme(): ThemeMode {
  const { mode, appearance } = readThemeHintSeed();
  if (mode) return mode;
  if (appearance) return appearance;
  try {
    const legacy = localStorage.getItem("theme");
    if (legacy && isThemeMode(legacy)) return legacy;
  } catch {
  }
  return "light";
}

export function ThemeModeProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const syncedTheme = useQuery(
    api.auth.getTheme,
    isAuthenticated ? {} : "skip",
  );
  const setThemeMutation = useMutation(api.auth.setTheme).withOptimisticUpdate(
    (localStore, args) => {
      localStore.setQuery(api.auth.getTheme, {}, args.theme);
    },
  );
  const [initialTheme] = useState(readInitialTheme);
  const [previewTheme, setPreviewTheme] = useState<ThemeMode | null>(null);

  const saveTheme = (theme: string) => {
    if (!isAuthenticated || !isThemeMode(theme)) return;
    void catchMutationError(
      setThemeMutation({ theme }),
      "Couldn't save theme",
      "theme-mode",
    );
  };

  return (
    <themeKit.ThemeProvider
      {...neutralThemePreset}
      storageKey="eva-theme"
      defaultTheme={initialTheme}
      enableColorScheme={false}
      forcedTheme={previewTheme ?? undefined}
      syncedTheme={syncedTheme}
      onThemeChange={saveTheme}
    >
      <ThemeModeBridge
        previewTheme={previewTheme}
        setPreviewTheme={setPreviewTheme}
      >
        {children}
      </ThemeModeBridge>
    </themeKit.ThemeProvider>
  );
}

function ThemeModeBridge({
  previewTheme,
  setPreviewTheme,
  children,
}: {
  previewTheme: ThemeMode | null;
  setPreviewTheme: (theme: ThemeMode | null) => void;
  children: React.ReactNode;
}) {
  const kit = themeKit.useTheme();
  const savedTheme: ThemeMode =
    kit.theme && isThemeMode(kit.theme) ? kit.theme : "light";
  const theme = previewTheme ?? savedTheme;
  const systemTheme = kit.systemTheme === "dark" ? "dark" : "light";
  const appearance = themeAppearance(theme, systemTheme);
  const savedAppearance = themeAppearance(savedTheme, systemTheme);

  useEffect(() => {
    writeThemeAppearanceHint(savedAppearance, savedTheme);
  }, [savedAppearance, savedTheme]);

  return (
    <ThemeModeContext.Provider
      value={{
        theme,
        appearance,
        resolvedTheme: appearanceToResolvedTheme(appearance),
        setTheme: kit.setTheme,
        setPreviewTheme,
      }}
    >
      {children}
    </ThemeModeContext.Provider>
  );
}
