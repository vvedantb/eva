import { expect, test } from "bun:test";
import fc from "fast-check";
import type { Id } from "../../convex/_generated/dataModel";
import { sanitizeSeededApps } from "../../convex/_repoSnapshots/sanitizeSeededApps";

function isRepoId(value: string): value is Id<"githubRepos"> {
  return /^[a-z0-9]{20,32}$/.test(value);
}

const ALLOWED_KEYS = new Set(["repoId", "seededSnapshotName", "app", "status"]);

const seededAppArb = fc.record(
  {
    repoId: fc.stringMatching(/^[a-z0-9]{20,32}$/).filter(isRepoId),
    seededSnapshotName: fc.option(fc.string({ maxLength: 12 }), { nil: null }),
    app: fc.string({ maxLength: 8 }),
    status: fc.constantFrom("running", "seeded", "fallback"),
    warmupStatus: fc.constantFrom("pending", "ready", "failed"),
  },
  { requiredKeys: ["repoId", "seededSnapshotName"] },
);

test("a35c88fbc: sanitized seeded apps carry only validator fields, keep their values, and are idempotent", () => {
  fc.assert(
    fc.property(fc.option(fc.array(seededAppArb, { maxLength: 6 }), { nil: undefined }), (input) => {
      const out = sanitizeSeededApps(input);
      if (input === undefined) {
        expect(out).toBeUndefined();
        return;
      }
      expect(out).toHaveLength(input.length);
      (out ?? []).forEach((app, i) => {
        const source = input[i];
        for (const key of Object.keys(app)) {
          expect(ALLOWED_KEYS.has(key)).toBe(true);
        }
        expect(app.repoId).toBe(source?.repoId ?? "");
        expect(app.seededSnapshotName).toBe(source?.seededSnapshotName ?? null);
        expect(app.app).toBe(source?.app);
        expect(app.status).toBe(source?.status);
      });
      expect(sanitizeSeededApps(out)).toEqual(out);
    }),
  );
});
