/** Public hostname suffixes of sandbox previews: Vercel Sandbox and Boat. */
export const SANDBOX_PREVIEW_HOST_SUFFIXES = [".vercel.run", ".on.boat.dev"];

/** Exact origin of a sandbox preview. Guards redirects, so keep it anchored. */
export const SANDBOX_PREVIEW_ORIGIN =
  /^https:\/\/[a-z0-9-]+\.(?:vercel\.run|on\.boat\.dev)$/;
