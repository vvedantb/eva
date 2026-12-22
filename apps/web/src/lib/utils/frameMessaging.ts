export function frameOrigin(frame: HTMLIFrameElement | null): string | null {
  if (!frame?.src) return null;
  try {
    const { protocol, origin } = new URL(frame.src);
    return protocol === "https:" || protocol === "http:" ? origin : null;
  } catch {
    return null;
  }
}

export function postToFrame(frame: HTMLIFrameElement | null, message: object) {
  const origin = frameOrigin(frame);
  if (frame && origin) frame.contentWindow?.postMessage(message, origin);
}

export function isFromFrame(
  event: MessageEvent,
  frame: HTMLIFrameElement | null,
): boolean {
  return (
    frame !== null &&
    frame.contentWindow !== null &&
    event.source === frame.contentWindow &&
    event.origin === frameOrigin(frame)
  );
}
