import { expect, test } from "bun:test";
import fc from "fast-check";
import { errorMessage } from "../../convex/_sandbox_runtime/helpers";

const text = fc.oneof(fc.constantFrom("", " ", "\n", "\t "), fc.string());
const fallback = fc.string({ minLength: 1 }).filter((value) => value.trim().length > 0);
const plainError = fc
  .tuple(fc.constantFrom("Error", "TypeError", "RangeError", "SyntaxError"), text)
  .map(([kind, message]) =>
    kind === "TypeError"
      ? new TypeError(message)
      : kind === "RangeError"
        ? new RangeError(message)
        : kind === "SyntaxError"
          ? new SyntaxError(message)
          : new Error(message),
  );
const withCause = fc
  .tuple(text, fc.oneof(plainError, text))
  .map(([message, cause]) => new Error(message, { cause }));
const aggregate = fc
  .tuple(fc.array(fc.oneof(plainError, text), { maxLength: 3 }), text)
  .map(([inner, message]) => new AggregateError(inner, message));
const anyError = fc.oneof(plainError, withCause, aggregate);

test("b4ab8813c: an error's extracted message is never blank when the fallback is not", () => {
  fc.assert(
    fc.property(anyError, fallback, (error, fallbackText) => {
      expect(errorMessage(error, fallbackText).trim().length).toBeGreaterThan(0);
    }),
  );
});

test("b4ab8813c: a non-blank error message is returned verbatim", () => {
  fc.assert(
    fc.property(anyError, fallback, (error, fallbackText) => {
      if (error.message.trim().length === 0) return;
      expect(errorMessage(error, fallbackText)).toBe(error.message);
    }),
  );
});
