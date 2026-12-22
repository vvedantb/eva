import { expect, test } from "bun:test";
import { raceConnectedTab, servePreviewLinks } from "./connectedTab";

test("a connected tab can open a deep link without sharing the path or waking a sandbox", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "locks");
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: { request: async (_key: string, _options: object, run: (lock: object) => Promise<void>) => run({}) },
  });
  const calls: object[] = [];
  const stop = servePreviewLinks(async (args) => {
    calls.push(args);
    return { ready: true, url: "https://app.vercel.run/?__eva_grant=fresh" };
  });
  const location = new URL("https://eva.example/p/session/abc?port=3000&path=%2Fdomcare%2Fcare-package-finder%2F");
  const { promise, resolve } = Promise.withResolvers<string>();
  const cancel = raceConnectedTab(location, resolve);
  try {
    expect(await promise).toBe("https://app.vercel.run/domcare/care-package-finder/?__eva_grant=fresh");
    expect(calls).toEqual([{ kind: "session", id: "abc", port: 3000, warmOnly: true }]);
  } finally {
    cancel?.();
    stop?.();
    if (descriptor) Object.defineProperty(navigator, "locks", descriptor);
    else Reflect.deleteProperty(navigator, "locks");
  }
});
