import { expect, test } from "bun:test";
import { transitionReveal } from "./envReveal";

test("an invalidated reveal cannot repopulate the old value after import", () => {
  const token = Symbol();
  const key = "API_KEY";
  const pending = transitionReveal(new Map(), { type: "start", key, token });
  const hidden = transitionReveal(pending, { type: "hide", key });
  expect(transitionReveal(hidden, { type: "finish", key, token, value: "old" }).has(key)).toBe(false);
  expect(transitionReveal(pending, { type: "finish", key, token, value: null }).has(key)).toBe(false);
});
