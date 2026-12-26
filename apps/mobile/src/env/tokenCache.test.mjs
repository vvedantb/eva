import assert from "node:assert/strict";
import { test } from "node:test";
import { stubModules } from "./testModules.mjs";

const store = new Map();
globalThis.fakeStore = store;

stubModules({
  "react-native": `export const Platform = { OS: "android" }; export const AppState = { currentState: "active" };`,
  "expo-secure-store": `
    export const AFTER_FIRST_UNLOCK = 0;
    export const getItemAsync = async (key) => globalThis.fakeStore.get(key) ?? null;
    export const setItemAsync = async (key, value) => { globalThis.fakeStore.set(key, value); };
    export const deleteItemAsync = async (key) => { globalThis.fakeStore.delete(key); };
  `,
  "@clerk/expo/token-cache": `
    export const tokenCache = {
      getToken: async (key) => globalThis.fakeStore.get(key) ?? null,
      saveToken: async (key, value) => { globalThis.fakeStore.set(key, value); },
      clearToken: async (key) => { globalThis.fakeStore.delete(key); },
    };
  `,
});
const { tokenCacheFor } = await import("./tokenCache.ts");

test("each environment keeps its own token, and a key change deletes neither", async () => {
  const evalucom = tokenCacheFor("evalucom");
  const personal = tokenCacheFor("personal");
  await evalucom.saveToken("__clerk_client_jwt", "work");
  await personal.saveToken("__clerk_client_jwt", "home");
  assert.deepEqual([...store], [
    ["__clerk_client_jwt", "work"],
    ["eva.personal.__clerk_client_jwt", "home"],
  ]);
  await evalucom.clearToken("__clerk_client_jwt");
  await personal.clearToken("__clerk_client_jwt");
  assert.equal(await evalucom.getToken("__clerk_client_jwt"), "work");
  assert.equal(await personal.getToken("__clerk_client_jwt"), "home");
});
