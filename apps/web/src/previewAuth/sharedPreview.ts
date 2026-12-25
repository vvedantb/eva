import { SANDBOX_PREVIEW_ORIGIN } from "@eva/shared/sandboxPreviewHosts";
import { preconnect } from "@/lib/utils/previewConnection";
import {
  PREVIEW_WAKE_KINDS,
  previewWakeSearchSchema,
  type PreviewWakeKind,
} from "@eva/shared/previewWake";
import { buildUrlWithPath } from "@/lib/components/previewPathHistory";
import { previewRetryDelay } from "@/lib/utils/previewRetry";

const hintKey = "eva:last-preview-origin";
const wakeTimeout = 240_000;

export function warmLastPreview() {
  try {
    const [path, origin, expires] =
      localStorage.getItem(hintKey)?.split(" ") ?? [];
    if (
      path === window.location.pathname &&
      origin &&
      Number(expires) > Date.now() &&
      SANDBOX_PREVIEW_ORIGIN.test(origin)
    ) {
      preconnect(origin);
    }
  } catch {}
}

type Open = (args: {
  kind: PreviewWakeKind;
  id: string;
  port?: number;
  poll: boolean;
}) => Promise<{ ready: boolean; url: string }>;

export function parsePreviewLink(location: Pick<Location, "pathname" | "search">) {
  const match = /^\/p\/([^/]+)\/([^/]+)\/?$/.exec(location.pathname);
  const kind = PREVIEW_WAKE_KINDS.find((value) => value === match?.[1]);
  if (!match?.[2] || !kind) throw new Error("This preview link is invalid.");
  const id = decodeURIComponent(match[2]);
  const { port, path } = previewWakeSearchSchema.parse(
    Object.fromEntries(new URLSearchParams(location.search)),
  );
  return { kind, id, port, path };
}

export async function openSharedPreview(
  location: Pick<Location, "pathname" | "search">,
  open: Open,
) {
  const { kind, id, port, path } = parsePreviewLink(location);
  const deadline = Date.now() + wakeTimeout;
  for (let misses = 0; Date.now() < deadline; misses++) {
    const preview = await open({ kind, id, port, poll: misses > 0 });
    if (preview.ready && preview.url) {
      try {
        const origin = new URL(preview.url).origin;
        localStorage.setItem(
          hintKey,
          `${location.pathname} ${origin} ${Date.now() + 3600000}`,
        );
      } catch {}
      return buildUrlWithPath(preview.url, path ?? "/");
    }
    if (!misses && preview.url) preconnect(new URL(preview.url).origin);
    await new Promise((resolve) =>
      setTimeout(resolve, previewRetryDelay(misses)),
    );
  }
  throw new Error(
    "The dev server did not answer in time. Open the chat in Eva to check its status.",
  );
}
