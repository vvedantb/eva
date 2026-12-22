import assert from "node:assert/strict";
import { test } from "node:test";
import { findViolations } from "./check-scroll-fade-motion.mjs";

test("a page-motion-off rule on every element without the scroll-fade exemption fails", () => {
  const css = `@layer components {
  html[data-page-motion="off"]
    *:not(.animate-spin, .shimmer-text),
  html[data-page-motion="off"] *::after {
    animation-duration: 0s !important;
  }
}`;
  const violations = findViolations(css);
  assert.equal(violations.length, 1);
  assert.match(violations[0].selector, /\*:not\(\.animate-spin/);
  assert.equal(violations[0].line, 2);
});

test("a bare universal selector and the animation shorthand fail", () => {
  assert.equal(findViolations("* { animation: fade 0s; }").length, 1);
  assert.equal(findViolations(".root * { animation-duration: 0ms }").length, 1);
});

test("the scroll-fade exemption passes", () => {
  const css = `html[data-page-motion="off"] *:not(.animate-spin, [class*="scroll-fade"]) {
  animation-duration: 0s !important;
}`;
  assert.deepEqual(findViolations(css), []);
});

test("class-scoped rules, pseudo-elements and non-zero durations pass", () => {
  const css = `html[data-page-motion="off"] .animate-in { animation-duration: 0s !important; }
* ::before { animation-duration: 0s; }
@media (prefers-reduced-motion: reduce) { * { animation-duration: 0.01ms !important; } }
* { animation: none; }`;
  assert.deepEqual(findViolations(css), []);
});
