import { expect, test } from "bun:test";
import fc from "fast-check";
import { convexDeploymentUrl } from "../../../../apps/web/src/lib/convexDeploymentUrl";

const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

const labelArb = fc
  .stringMatching(/^[a-z][a-z0-9-]{0,10}[a-z0-9]$/)
  .filter((label) => label.slice(2, 4) !== "--");
const portArb = fc.option(fc.integer({ min: 1, max: 65535 }), { nil: undefined });

const hostArb = fc.oneof(
  fc.constantFrom(...LOOPBACK_HOSTS),
  fc.tuple(labelArb, fc.constantFrom("convex.cloud", "vercel.run", "eva.dev")).map(([label, domain]) => `${label}.${domain}`),
);

const originArb = fc
  .tuple(fc.constantFrom("http", "https"), hostArb, portArb)
  .map(([scheme, host, port]) => `${scheme}://${host}${port === undefined ? "" : `:${port}`}`);

const configuredArb = fc
  .tuple(originArb, fc.constantFrom("", "/", "/sub", "/sub/"))
  .map(([origin, path]) => `${origin}${path}`);

function isLoopbackUrl(url: string): boolean {
  return LOOPBACK_HOSTS.includes(new URL(url).hostname);
}

test("9db084e94: a page served from a non-loopback origin is never pointed at a loopback Convex address", () => {
  fc.assert(
    fc.property(configuredArb, originArb, (configured, pageOrigin) => {
      fc.pre(!isLoopbackUrl(pageOrigin));
      const address = convexDeploymentUrl(configured, pageOrigin);
      expect(isLoopbackUrl(address)).toBe(false);
      expect(address.endsWith("/")).toBe(false);
    }),
  );
});

test("9db084e94: a reachable Convex address is kept, only without a trailing slash", () => {
  fc.assert(
    fc.property(configuredArb, originArb, (configured, pageOrigin) => {
      fc.pre(!isLoopbackUrl(configured) || isLoopbackUrl(pageOrigin));
      const address = convexDeploymentUrl(configured, pageOrigin);
      expect(address.endsWith("/")).toBe(false);
      expect(`${address}/`).toBe(new URL(`${configured.replace(/\/$/, "")}/`).toString());
    }),
  );
});
