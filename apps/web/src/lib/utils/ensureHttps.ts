export function ensureHttps(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:") {
      parsed.protocol = "https:";
    }
    return parsed.protocol === "https:" ? parsed.toString() : "about:blank";
  } catch {
    return "about:blank";
  }
}
