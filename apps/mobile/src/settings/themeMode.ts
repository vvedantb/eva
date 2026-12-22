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

export const restoreThemeMode = themeModeStore.restore;

export const useThemeMode: () => ThemeMode = themeModeStore.useMode;

export function AccountThemeSync() {
  useAccountThemeSync({ store: themeModeStore, saved: useQuery(api.auth.getTheme, {}) });
  return null;
}

export function useSetThemeMode(): (mode: ThemeMode) => void {
  const save = useMutation(api.auth.setTheme).withOptimisticUpdate((store, args) => {
    store.setQuery(api.auth.getTheme, {}, args.theme);
  });
  return (mode) => {
    themeModeStore.set(mode);
    save({ theme: mode }).catch(() => toast.error("Couldn't save theme"));
  };
}
