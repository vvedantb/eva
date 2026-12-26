import assert from "node:assert/strict";
import { test } from "node:test";
import { stubModules } from "./testModules.mjs";

const clients = [];
const listeners = new Set();
globalThis.fakeClients = clients;
globalThis.fakeListeners = listeners;

stubModules({
  "react-native": `export const AppState = { addEventListener: (_, listener) => {
    globalThis.fakeListeners.add(listener);
    return { remove: () => globalThis.fakeListeners.delete(listener) };
  } };`,
  "@eva/shared/socketWatch": `export const pingServer = () => {};
    export const watchSocket = () => ({ webSocketConstructor: class {}, wake: () => {} });`,
  "./StableConvexClient": `export class StableConvexClient {
    closed = false;
    constructor(url) { this.url = url; globalThis.fakeClients.push(this); }
    async close() { this.closed = true; }
  }`,
});
const { getConvexClient, setConvexProfile } = await import("../convex/client.ts");

test("a switch connects to the new backend and closes the old client only when asked", () => {
  const first = getConvexClient();
  assert.equal(first.url, "https://evalucom.convex.cloud");

  const closePrevious = setConvexProfile("personal");
  assert.equal(getConvexClient().url, "https://dazzling-dogfish-581.eu-west-1.convex.cloud");
  assert.equal(listeners.size, 1);
  assert.equal(first.closed, false);
  closePrevious();
  assert.equal(first.closed, true);
  assert.equal(getConvexClient().closed, false);

  setConvexProfile("personal")();
  assert.equal(clients.length, 2);
  assert.equal(getConvexClient().closed, false);
});
