import { expect, test } from "bun:test";
import fc from "fast-check";
import { isUsageLimitError } from "@eva/shared/agentTurnLimits";
import { captureClaudeUsageLimitError } from "../../callback-src/runtime/usageLimits";
import { callbackState } from "../../callback-src/runtime/state";

const CLAUDE_LIMIT_WORDINGS = [
  "You're out of extra usage",
  "You've hit your session limit",
  "You've hit your individual spend limit",
  "You've hit your 5-hour limit",
  "You've hit your weekly limit",
  "Rate limit reached",
  "Usage limit reached",
  "Token limit exceeded",
];

const randomCaseArb = (text: string) =>
  fc
    .array(fc.boolean(), { minLength: text.length, maxLength: text.length })
    .map((flags) =>
      Array.from(text, (char, index) => (flags[index] ? char.toUpperCase() : char.toLowerCase())).join(""),
    );

const limitMessageArb = fc
  .tuple(
    fc.string({ maxLength: 20 }),
    fc.constantFrom(...CLAUDE_LIMIT_WORDINGS).chain(randomCaseArb),
    fc.string({ maxLength: 20 }),
  )
  .map(([before, wording, after]) => `${before}${wording}${after}`);

function callbackFlagsLimit(message: string): boolean {
  callbackState.usageLimitSnapshot = null;
  captureClaudeUsageLimitError(message);
  const flagged = callbackState.usageLimitSnapshot?.status === "rejected";
  callbackState.usageLimitSnapshot = null;
  return flagged;
}

test("45ed75483: every Claude limit wording, in any case and surrounded by any text, is classified as a usage limit by both the workflow and the callback", () => {
  fc.assert(
    fc.property(limitMessageArb, (message) => {
      expect(isUsageLimitError(message)).toBe(true);
      expect(callbackFlagsLimit(message)).toBe(true);
    }),
  );
});

test("45ed75483: the workflow and callback usage-limit classifiers agree on every message", () => {
  fc.assert(
    fc.property(fc.oneof(fc.string({ maxLength: 40 }), limitMessageArb), (message) => {
      expect(callbackFlagsLimit(message)).toBe(isUsageLimitError(message));
    }),
  );
});
