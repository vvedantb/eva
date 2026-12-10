import { api } from "@eva/backend";
import type { ThemeMode } from "@eva/shared";
import {
  createThemeModeStore,
  secureStoreStorage,
  useAccountThemeSync,
} from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";

const themeModeStore = createThemeModeStore({
  key: "eva.colorScheme",
  storage: secureStoreStorage,
});

/** Applies this phone's last mode once at start. Defaults to the system setting. */
export const restoreThemeMode = themeModeStore.restore;

/** The current mode, "system" included (NativeWind only reports the resolved scheme). */
export const useThemeMode: () => ThemeMode = themeModeStore.useMode;

/**
 * Takes the account's mode when it loads or changes (a pick on the web, too).
 * `null` means never saved: the phone's mode stays. Mount once, signed in.
 */
export function AccountThemeSync() {
  useAccountThemeSync({ store: themeModeStore, saved: useQuery(api.auth.getTheme, {}) });
  return null;
}

/**
 * Picks a mode: this phone paints it at once and keeps it, and the account
 * saves it for the web and other phones (System too, as the web does).
 */
export function useSetThemeMode(): (mode: ThemeMode) => void {
  const save = useMutation(api.auth.setTheme).withOptimisticUpdate((store, args) => {
    store.setQuery(api.auth.getTheme, {}, args.theme);
  });
  return (mode) => {
    themeModeStore.set(mode);
    save({ theme: mode }).catch(() => toast.error("Couldn't save theme"));
  };
}
