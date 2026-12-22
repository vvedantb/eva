const PREVIEW_GRANT_PARAM = "__eva_grant";

export function stripPreviewGrant(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete(PREVIEW_GRANT_PARAM);
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function stripPreviewGrantFromPath(path: string): string {
  const trimmed = path.trim();
  if (trimmed.length === 0) return "/";
  const withSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  try {
    const parsed = new URL(withSlash, "https://eva.invalid");
    parsed.searchParams.delete(PREVIEW_GRANT_PARAM);
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
  } catch {
    return withSlash;
  }
}

export function carryPreviewGrant(fromUrl: string, toUrl: string): string {
  try {
    const grant = new URL(fromUrl).searchParams.get(PREVIEW_GRANT_PARAM);
    if (!grant) return toUrl;
    const target = new URL(toUrl);
    target.searchParams.set(PREVIEW_GRANT_PARAM, grant);
    return target.toString();
  } catch {
    return toUrl;
  }
}
