const LOOPBACK_HOSTNAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);

const PROXIED_CONVEX_PATH = "/__convex";

function isLoopback(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname);
}

function withoutTrailingSlash(url: string): string {
  return url.endsWith("/") ? url.slice(0, -1) : url;
}

export function convexDeploymentUrl(
  configured: string,
  pageOrigin: string,
): string {
  const resolved = new URL(configured, pageOrigin);
  const reachable =
    !isLoopback(resolved.hostname) || isLoopback(new URL(pageOrigin).hostname);
  return withoutTrailingSlash(
    reachable
      ? resolved.toString()
      : new URL(PROXIED_CONVEX_PATH, pageOrigin).toString(),
  );
}
