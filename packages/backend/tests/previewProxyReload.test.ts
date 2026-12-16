import { expect, test } from "bun:test";
import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import { previewProxySource } from "./_helpers/previewProxySource";

test("only the trusted parent can ask a live preview to reload its current page", () => {
  const start = previewProxySource.indexOf("const injectedScript =");
  const end = previewProxySource.indexOf("// The local Convex backend", start);
  const template = previewProxySource.slice(start, end);
  const source = new Function(
    "PREVIEW_FRAME_MESSAGE",
    "return String.raw`" + template + "`",
  )(PREVIEW_FRAME_MESSAGE);
  const origin = "https://eva.example";
  const script = new Function(
    "annotationParentOrigin",
    source + "\nreturn injectedScript;",
  )(() => origin);
  const parent = { postMessage() {} };
  const calls: string[] = [];
  const page = {
    parent,
    history: {},
    location: {
      href: "https://app.vercel.run/items?q=1#details",
      reload() {
        calls.push("reload");
      },
    },
    addEventListener(type: string, handler: (event: object) => void) {
      if (type === "message") receive = handler;
    },
  };
  let receive: (event: object) => void = () => {
    throw new Error("Missing message listener");
  };
  new Function("window", "document", script)(page, { addEventListener() {} });
  const event = {
    source: parent,
    origin,
    data: { type: PREVIEW_FRAME_MESSAGE.reload },
    ports: [
      {
        postMessage(value: string) {
          calls.push(value);
        },
      },
    ],
  };
  receive({ ...event, origin: "https://elsewhere.example" });
  receive({ ...event, source: {} });
  expect(calls).toEqual([]);
  receive(event);
  expect(calls).toEqual(["reloading", "reload"]);
});
