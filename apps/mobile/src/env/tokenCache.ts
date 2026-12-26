import type { TokenCache } from "@clerk/expo";
import { tokenCache as defaultTokenCache } from "@clerk/expo/token-cache";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";
import type { ProfileId } from "@/env/profile";

const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

/**
 * Clerk calls `clearToken` only when the publishable key changes, and it calls
 * it on the cache of the instance it is changing to. Here that is an
 * environment switch, so deleting would sign the user out of the target.
 */
const keepToken = () => {};

function prefixedTokenCache(prefix: string): TokenCache {
  return {
    getToken: async (key) => {
      const startedWhileActive = AppState.currentState === "active";
      try {
        return await SecureStore.getItemAsync(prefix + key, OPTIONS);
      } catch (error) {
        // A locked iOS keychain is not a corrupt entry.
        if (Platform.OS === "ios" && (!startedWhileActive || AppState.currentState !== "active")) throw error;
        await SecureStore.deleteItemAsync(prefix + key, OPTIONS);
        return null;
      }
    },
    saveToken: (key, token) => SecureStore.setItemAsync(prefix + key, token, OPTIONS),
    clearToken: keepToken,
  };
}

// Evalucom keeps Clerk's own keys, so an upgrade does not sign anyone out.
// `defaultTokenCache` is undefined on web, and so are both caches there.
const caches: Record<ProfileId, TokenCache | undefined> = {
  evalucom: defaultTokenCache && { ...defaultTokenCache, clearToken: keepToken },
  personal: defaultTokenCache && prefixedTokenCache("eva.personal."),
};

export function tokenCacheFor(profileId: ProfileId): TokenCache | undefined {
  return caches[profileId];
}
