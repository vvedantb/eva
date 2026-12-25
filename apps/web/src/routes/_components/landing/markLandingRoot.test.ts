import { expect, test } from "bun:test";
import { Window } from "happy-dom";
import { markLandingRoot } from "./markLandingRoot";

test("forces dark while mounted without touching the saved light theme", () => {
  const page = new Window({ url: "https://eva.test" });
  const originals = ["document", "localStorage"].map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
  }));
  for (const { key } of originals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: Reflect.get(page, key),
    });
  }
  const hint = JSON.stringify({ mode: "light", appearance: "light" });
  localStorage.setItem("eva-custom-theme-hint", hint);
  localStorage.setItem("eva-theme", "light");
  const root = document.documentElement;
  root.classList.add("light");

  const unmount = markLandingRoot(document.body);
  expect(root.className).toBe("dark");
  unmount?.();

  expect(root.className).toBe("light");
  expect(localStorage.getItem("eva-custom-theme-hint")).toBe(hint);
  expect(localStorage.getItem("eva-theme")).toBe("light");

  for (const { key, descriptor } of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});
