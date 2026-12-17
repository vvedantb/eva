import { expect, test } from "bun:test";
import { z } from "zod";
import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import { reloadPreviewFrame } from "./reloadPreviewFrame";

const initial = "https://app.vercel.run/start?__eva_grant=old";
function frame(
  postMessage: (message: object, origin: string, ports: MessagePort[]) => void,
) {
  return z.custom<HTMLIFrameElement>().parse(
    Object.assign(new EventTarget(), {
      src: initial,
      isConnected: true,
      contentWindow: { postMessage },
    }),
  );
}

test("refresh immediately asks the current page to reload without replaying its grant", async () => {
  let sent = false;
  const iframe = frame((message, origin, ports) => {
    sent = true;
    expect(message).toEqual({ type: PREVIEW_FRAME_MESSAGE.reload });
    expect(origin).toBe("https://app.vercel.run");
    ports[0]?.postMessage("reloading");
    ports[0]?.close();
  });
  reloadPreviewFrame(iframe, "/current?tab=2#notes");
  expect(sent).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(iframe.src).toBe(initial);
});

test("an older frame falls back to the clean current path", async () => {
  const iframe = frame((_message, _origin, ports) => ports[0]?.close());
  reloadPreviewFrame(iframe, "/current?tab=2#notes");
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(iframe.src).toBe("https://app.vercel.run/current?tab=2#notes");
});
