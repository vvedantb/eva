import { PREVIEW_GRANT_PARAM } from "../previewGrantConfig";

export function normalizeStickyPreviewPath(raw: string): string {
  const trimmed = raw.trim();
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

export function assertStickyPreviewPort(port: number): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid port");
  }
}
