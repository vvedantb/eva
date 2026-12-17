import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import { frameOrigin } from "@/lib/utils/frameMessaging";
import { stripPreviewGrant } from "@/lib/utils/previewGrant";
import { buildUrlWithPath } from "../previewPathHistory";

const pending = new WeakSet<HTMLIFrameElement>();

/** Reload the live document. Older proxies and error pages use a clean URL instead. */
export function reloadPreviewFrame(
  frame: HTMLIFrameElement,
  path: string | null,
) {
  const origin = frameOrigin(frame);
  const target = frame.contentWindow;
  if (!origin || !target || pending.has(frame)) return;
  const initial = frame.src;
  const { port1, port2 } = new MessageChannel();
  const finish = () => {
    clearTimeout(timer);
    frame.removeEventListener("load", finish);
    port1.close();
    pending.delete(frame);
  };
  const fallback = () => {
    finish();
    if (!frame.isConnected || frame.src !== initial) return;
    const clean = stripPreviewGrant(initial);
    frame.src = path === null ? clean : buildUrlWithPath(clean, path);
  };
  const timer = setTimeout(fallback, 350);
  pending.add(frame);
  frame.addEventListener("load", finish, { once: true });
  port1.onmessage = (event) => {
    if (event.data === "reloading") finish();
  };
  try {
    target.postMessage({ type: PREVIEW_FRAME_MESSAGE.reload }, origin, [port2]);
  } catch {
    fallback();
  }
}
