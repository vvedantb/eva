import { expect, test } from "bun:test";
import fc from "fast-check";
import { customerConvexOrigin } from "../../convex/_env/publicConvexUrls";

const hostArb = fc.oneof(
  fc.domain(),
  fc.domain().map((host) => `${host}.convex.cloud`),
  fc.domain().map((host) => `${host}.convex.cloud.${host}`),
  fc.constantFrom("convex.cloud", "x.convex.cloud", "x.eu-west-1.convex.cloud", "evil.com", "127.0.0.1", "[::1]"),
);

const urlArb = fc
  .tuple(
    fc.constantFrom("https://", "http://", "ftp://", "javascript:", "//", "HTTPS://"),
    fc.constantFrom("", "user@", "user:pw@", "x.convex.cloud@", "x.convex.cloud:pw@"),
    hostArb,
    fc.constantFrom("", ":443", ":8080", "/", "/api", "#.convex.cloud", "?h=.convex.cloud", "\\@x.convex.cloud"),
  )
  .map(([scheme, auth, host, tail]) => `${scheme}${auth}${host}${tail}`);

function originOrNull(url: string): string | null {
  try {
    return customerConvexOrigin(url);
  } catch {
    return null;
  }
}

test("edd995529: a Convex URL that gets the deploy key is always an https *.convex.cloud origin", () => {
  fc.assert(
    fc.property(fc.oneof(urlArb, fc.webUrl()), (url) => {
      const origin = originOrNull(url);
      if (origin === null) return;
      const parsed = new URL(origin);
      expect(parsed.protocol).toBe("https:");
      expect(parsed.username).toBe("");
      expect(parsed.password).toBe("");
      expect(parsed.hostname.endsWith(".convex.cloud")).toBe(true);
      expect(new URL(url).hostname).toBe(parsed.hostname);
    }),
    { numRuns: 1000 },
  );
});
