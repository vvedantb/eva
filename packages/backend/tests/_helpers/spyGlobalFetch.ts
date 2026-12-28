import { afterEach, mock } from "bun:test";

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

let realFetch: typeof fetch | undefined;

/**
 * `spyOn(globalThis, "fetch")` throws once convex-test has made `fetch` an
 * accessor, so this assigns a mock and puts the real one back after the test.
 */
export function spyGlobalFetch(impl?: FetchImpl) {
  const real = (realFetch ??= globalThis.fetch);
  const spy = mock<FetchImpl>(impl ?? real);
  globalThis.fetch = Object.assign(
    (input: string | URL | Request, init?: RequestInit) => spy(input, init),
    { preconnect: real.preconnect },
  );
  return spy;
}

export function restoreGlobalFetch() {
  if (!realFetch) return;
  globalThis.fetch = realFetch;
  realFetch = undefined;
}

afterEach(restoreGlobalFetch);
