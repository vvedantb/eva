import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  isRetryableGitNetworkError,
  isTransientTransportError,
} from "../../convex/_sandbox_runtime/git";

const tlsMarkers = [
  "GnuTLS recv error (-110): The TLS connection was non-properly terminated.",
  "gnutls recv error",
  "tls connection was non-properly terminated",
  "remote end hung up unexpectedly",
  "HTTP/2 stream 1 was not closed cleanly",
  "early EOF",
  "Connection reset by peer",
  "RPC failed; curl 56",
];

const markerArb = fc
  .constantFrom(...tlsMarkers)
  .chain((marker) =>
    fc
      .array(fc.boolean(), { minLength: marker.length, maxLength: marker.length })
      .map((upper) =>
        Array.from(marker, (char, index) =>
          upper[index] ? char.toUpperCase() : char.toLowerCase(),
        ).join(""),
      ),
  );

test("c12c6672f: git TLS and transport drop errors are retryable in any casing and any surrounding text", () => {
  fc.assert(
    fc.property(
      fc.string({ maxLength: 40 }),
      markerArb,
      fc.string({ maxLength: 40 }),
      (before, marker, after) => {
        const message = `${before}${marker}${after}`;
        expect(isTransientTransportError(message)).toBe(true);
        expect(isRetryableGitNetworkError(message)).toBe(true);
      },
    ),
  );
});
