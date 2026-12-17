import { z } from "zod";
import { PREVIEW_WAKE_KINDS } from "@eva/shared/previewWake";
import { parsePreviewLink } from "./sharedPreview";
import { buildUrlWithPath } from "@/lib/components/previewPathHistory";

const channelName = "eva:preview:v1";
const request = z.object({
  nonce: z.string().uuid(),
  kind: z.enum(PREVIEW_WAKE_KINDS),
  id: z.string().min(1).max(128),
  port: z.number().int().positive().max(65535).optional(),
});

type Warm = (args: Omit<z.infer<typeof request>, "nonce"> & { warmOnly: true }) =>
  Promise<{ ready: boolean; url: string }>;

// Same-origin tabs only. Never send a Clerk/Convex token or persist the grant.
export function servePreviewLinks(warm: Warm) {
  if (typeof BroadcastChannel === "undefined" || !navigator.locks) return;
  let inbox: BroadcastChannel;
  try {
    inbox = new BroadcastChannel(channelName);
  } catch {
    return;
  }
  let active = true;
  inbox.onmessage = ({ data }) => {
    const parsed = request.safeParse(data);
    if (!parsed.success) return;
    const { nonce, ...args } = parsed.data;
    const name = channelName + nonce;
    void navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
      if (!lock || !active) return;
      const result = await warm({ ...args, warmOnly: true });
      if (!active || !result.ready) return;
      const reply = new BroadcastChannel(name);
      reply.postMessage(result.url);
      reply.close();
    }).catch(() => {});
  };
  return () => {
    active = false;
    inbox.close();
  };
}

export function raceConnectedTab(location: Pick<Location, "href" | "pathname" | "search">, navigate: (url: string) => void) {
  if (typeof BroadcastChannel === "undefined" || !location.pathname.startsWith("/p/")) return;
  try {
    const { path, ...args } = parsePreviewLink(location);
    const nonce = crypto.randomUUID();
    const href = location.href;
    const reply = new BroadcastChannel(channelName + nonce);
    const close = () => {
      clearTimeout(timer);
      reply.close();
    };
    const timer = setTimeout(close, 5000);
    reply.onmessage = ({ data }) => {
      if (href !== location.href || typeof data !== "string") return;
      let url: URL;
      try { url = new URL(data); } catch { return; }
      if (!/^https:\/\/[a-z0-9-]+\.vercel\.run$/.test(url.origin) ||
          url.username || url.password || !url.searchParams.get("__eva_grant")) return;
      close();
      navigate(buildUrlWithPath(data, path ?? "/"));
    };
    const inbox = new BroadcastChannel(channelName);
    inbox.postMessage({ ...args, nonce });
    inbox.close();
    return close;
  } catch {
    // Storage restrictions or an invalid link fall through to the normal handoff.
    return;
  }
}
