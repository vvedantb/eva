import { expect, test } from "bun:test";
import fc from "fast-check";
import { normalizeStickyPreviewPath } from "../../convex/_sandbox/stickyPreview";
import { PREVIEW_GRANT_PARAM } from "../../convex/previewGrantConfig";
import { stripPreviewGrantFromPath } from "../../../../apps/web/src/lib/utils/previewGrant";

const segmentArb = fc.stringMatching(/^[a-zA-Z0-9._~-]{1,8}$/);
const valueArb = fc.stringMatching(/^[a-zA-Z0-9._~-]{0,12}$/);

const previewPathArb = fc
  .record({
    leadingSlash: fc.boolean(),
    pad: fc.constantFrom("", " ", "\t"),
    segments: fc.array(segmentArb, { maxLength: 4 }),
    params: fc.array(
      fc.tuple(fc.oneof(fc.constant(PREVIEW_GRANT_PARAM), segmentArb), valueArb),
      { maxLength: 5 },
    ),
    hash: fc.option(segmentArb, { nil: undefined }),
  })
  .map(({ leadingSlash, pad, segments, params, hash }) => {
    const path = `${leadingSlash ? "/" : ""}${segments.join("/")}`;
    const query = params.length === 0 ? "" : `?${params.map(([key, value]) => `${key}=${value}`).join("&")}`;
    return `${pad}${path}${query}${hash === undefined ? "" : `#${hash}`}${pad}`;
  });

function carriesGrant(path: string): boolean {
  return new URL(path, "https://eva.invalid").searchParams.has(PREVIEW_GRANT_PARAM);
}

test("679fb82b2: a stored sticky preview path is rooted, never carries the grant token, and is stable when normalized again", () => {
  fc.assert(
    fc.property(previewPathArb, (raw) => {
      const normalized = normalizeStickyPreviewPath(raw);
      expect(normalized.startsWith("/")).toBe(true);
      expect(carriesGrant(normalized)).toBe(false);
      expect(normalizeStickyPreviewPath(normalized)).toBe(normalized);
    }),
  );
});

test("679fb82b2: the web preview path strip never leaves the grant token and agrees with the backend normalizer", () => {
  fc.assert(
    fc.property(previewPathArb, (raw) => {
      const stripped = stripPreviewGrantFromPath(raw);
      expect(carriesGrant(stripped)).toBe(false);
      expect(stripped).toBe(normalizeStickyPreviewPath(raw));
    }),
  );
});
