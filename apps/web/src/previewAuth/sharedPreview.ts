import {
  PREVIEW_WAKE_KINDS,
  previewWakeSearchSchema,
  type PreviewWakeKind,
} from "@eva/shared/previewWake";
import { buildUrlWithPath } from "@/lib/components/previewPathHistory";
import { previewRetryDelay } from "@/lib/utils/previewRetry";

const hintKey = "eva:last-preview-origin";
const wakeTimeout = 240_000;

export function preconnect(origin: string, anonymous = false) {
  if (origin === window.location.origin) return;
  if (
    Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="preconnect"]'),
    ).some(
      (link) => link.href === origin + "/" && !!link.crossOrigin === anonymous,
    )
  )
    return;
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = origin;
  if (anonymous) link.crossOrigin = "anonymous";
  document.head.append(link);
}

export function warmLastPreview() {
  try {
    const [path, origin, expires] =
      localStorage.getItem(hintKey)?.split(" ") ?? [];
    if (
      path === window.location.pathname &&
      origin &&
      Number(expires) > Date.now() &&
      /^https:\/\/[a-z0-9-]+\.vercel\.run$/.test(origin)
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

export async function openSharedPreview(
  location: Pick<Location, "pathname" | "search">,
  open: Open,
) {
  const match = /^\/p\/([^/]+)\/([^/]+)\/?$/.exec(location.pathname);
  const kind = PREVIEW_WAKE_KINDS.find((value) => value === match?.[1]);
  if (!match?.[2] || !kind) throw new Error("This preview link is invalid.");
  const id = decodeURIComponent(match[2]);
  const { port, path } = previewWakeSearchSchema.parse(
    Object.fromEntries(new URLSearchParams(location.search)),
  );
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
