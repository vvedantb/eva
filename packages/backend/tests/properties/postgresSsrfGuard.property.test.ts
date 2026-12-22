import { expect, test } from "bun:test";
import fc from "fast-check";
import { isBlockedPostgresAddress } from "../../convex/_mcp/postgresSsrfGuard";

const octet = fc.integer({ min: 0, max: 255 });

const privateV4Arb = fc.oneof(
  fc.tuple(fc.constant(10), octet, octet, octet),
  fc.tuple(fc.constant(127), octet, octet, octet),
  fc.tuple(fc.constant(0), octet, octet, octet),
  fc.tuple(fc.constant(169), fc.constant(254), octet, octet),
  fc.tuple(fc.constant(172), fc.integer({ min: 16, max: 31 }), octet, octet),
  fc.tuple(fc.constant(192), fc.constant(168), octet, octet),
  fc.tuple(fc.constant(100), fc.integer({ min: 64, max: 127 }), octet, octet),
  fc.tuple(fc.integer({ min: 224, max: 255 }), octet, octet, octet),
).map((parts) => parts.join("."));

function v4ToHexPair(address: string): string {
  const [a = 0, b = 0, c = 0, d = 0] = address.split(".").map(Number);
  return `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
}

test("edd995529: a loopback, private, link-local, CGNAT or reserved IPv4 is blocked in every spelling", () => {
  fc.assert(
    fc.property(privateV4Arb, (address) => {
      expect(isBlockedPostgresAddress(address)).toBe(true);
      expect(isBlockedPostgresAddress(`::ffff:${address}`)).toBe(true);
      expect(isBlockedPostgresAddress(`::ffff:${v4ToHexPair(address)}`)).toBe(true);
      expect(isBlockedPostgresAddress(`64:ff9b::${address}`)).toBe(true);
    }),
  );
});

test("edd995529: anything that is not an IP literal is blocked", () => {
  fc.assert(
    fc.property(fc.oneof(fc.domain(), fc.string()), (host) => {
      fc.pre(!/^[0-9.]+$/.test(host) && !host.includes(":"));
      expect(isBlockedPostgresAddress(host)).toBe(true);
    }),
  );
});
