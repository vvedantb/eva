import { expect, test } from "bun:test";
import fc from "fast-check";
import { splitCursorModel } from "../../callback-src/config.js";

const LEVELS = ["low", "medium", "high", "xhigh"];
const baseId = fc
  .stringMatching(/^[a-z][a-z0-9.]{0,10}(-[a-z0-9.]{1,8}){0,2}$/)
  .filter(
    (base) =>
      !base.startsWith("cursor-") &&
      !LEVELS.some((level) => base.endsWith(`-${level}`)),
  );

test("195e8509d: a reasoning-suffixed cursor slug splits into its bare base id and level", () => {
  fc.assert(
    fc.property(baseId, fc.constantFrom(...LEVELS), fc.boolean(), (base, level, legacyPrefix) => {
      const raw = `${legacyPrefix ? "cursor-grok-" : ""}${base}-${level}`;
      const split = splitCursorModel(raw);
      expect(split.level).toBe(level);
      expect(split.base).toBe(legacyPrefix ? `grok-${base}` : base);
      expect(LEVELS.some((l) => split.base.endsWith(`-${l}`))).toBe(false);
    }),
  );
});

test("195e8509d: splitting then re-joining base and level restores the unprefixed slug", () => {
  fc.assert(
    fc.property(
      fc.constantFrom("", "cursor-grok-", "cursor-"),
      fc.string(),
      fc.constantFrom("", ...LEVELS.map((level) => `-${level}`)),
      (prefix, middle, suffix) => {
      const raw = `${prefix}${middle}${suffix}`;
      const split = splitCursorModel(raw);
      const rejoined = split.level ? `${split.base}-${split.level}` : split.base;
      const unprefixed = raw.startsWith("cursor-grok-") ? raw.slice("cursor-".length) : raw;
      expect(rejoined).toBe(unprefixed);
      },
    ),
  );
});
