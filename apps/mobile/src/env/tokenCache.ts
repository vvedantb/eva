import type { TokenCache } from "@clerk/expo";
import { tokenCache as defaultTokenCache } from "@clerk/expo/token-cache";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";
import type { ProfileId } from "@/env/profile";

const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

const keepTokenOnKeyChange = () => {};

function prefixedTokenCache(prefix: string): TokenCache {
  return {
    getToken: async (key) => {
      const startedWhileActive = AppState.currentState === "active";
      try {
        return await SecureStore.getItemAsync(prefix + key, OPTIONS);
      } catch (error) {
        const keychainMayBeLocked =
          Platform.OS === "ios" && (!startedWhileActive || AppState.currentState !== "active");
        if (keychainMayBeLocked) throw error;
        await SecureStore.deleteItemAsync(prefix + key, OPTIONS);
        return null;
      }
    },
    saveToken: (key, token) => SecureStore.setItemAsync(prefix + key, token, OPTIONS),
    clearToken: keepTokenOnKeyChange,
  };
}

const upgradeSafeCache = defaultTokenCache && { ...defaultTokenCache, clearToken: keepTokenOnKeyChange };

const caches: Record<ProfileId, TokenCache | undefined> = {
  evalucom: upgradeSafeCache,
  personal: defaultTokenCache && prefixedTokenCache("eva.personal."),
};

export function tokenCacheFor(profileId: ProfileId): TokenCache | undefined {
  return caches[profileId];
}
