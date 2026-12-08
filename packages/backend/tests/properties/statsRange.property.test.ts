import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  TIME_RANGES,
  getPreviousStartTime,
  getStartTime,
} from "@eva/shared/statsRange";

const range = fc.constantFrom(...TIME_RANGES);
const now = fc.integer({ min: 1_000_000_000_000, max: 4_000_000_000_000 });
const shift = fc.integer({ min: -100_000_000_000, max: 100_000_000_000 });

test("3b009f604: a range's window start is a pure function of the passed-in now", () => {
  fc.assert(
    fc.property(range, now, shift, (selected, at, delta) => {
      const start = getStartTime(selected, at);
      const shifted = getStartTime(selected, at + delta);
      expect(getStartTime(selected, at)).toBe(start);
      if (start === undefined || shifted === undefined) {
        expect(shifted).toBe(start);
        return;
      }
      expect(start).toBeLessThan(at);
      expect(shifted).toBe(start + delta);
    }),
  );
});

test("3b009f604: the previous window is the same length and ends where the current one starts", () => {
  fc.assert(
    fc.property(range, now, (selected, at) => {
      const start = getStartTime(selected, at);
      const previous = getPreviousStartTime(selected, at);
      if (start === undefined) {
        expect(previous).toBeUndefined();
        return;
      }
      expect(previous).toBe(start - (at - start));
    }),
  );
});
