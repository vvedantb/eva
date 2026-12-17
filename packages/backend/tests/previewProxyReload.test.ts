import { expect, test } from "bun:test";
import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import { previewProxySource } from "./_helpers/previewProxySource";

function navigationScript(origin: string) {
  const start = previewProxySource.indexOf("const injectedScript =");
  const end = previewProxySource.indexOf("// The local Convex backend", start);
  const template = previewProxySource.slice(start, end);
  const source = new Function(
    "PREVIEW_FRAME_MESSAGE",
    "return String.raw`" + template + "`",
  )(PREVIEW_FRAME_MESSAGE);
  return new Function(
    "annotationParentOrigin",
    source + "\nreturn injectedScript;",
  )(() => origin);
}

test("only the trusted parent can ask a live preview to reload its current page", () => {
  const origin = "https://eva.example";
  const script = navigationScript(origin);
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

test("the injected browser timer reports buffered content paint only to Eva", () => {
  const origin = "https://eva.example";
  const messages: object[] = [];
  const measures: string[] = [];
  const page = {
    parent: {
      postMessage(data: object, target: string) {
        messages.push({ data, target });
      },
    },
    history: {},
    location: { href: "https://app.vercel.run/" },
    addEventListener() {},
  };
  class Observer {
    static supportedEntryTypes = ["paint"];
    constructor(private callback: (list: object) => void) {}
    observe(options: object) {
      expect(options).toEqual({ type: "paint", buffered: true });
      this.callback({
        getEntries: () => [{ name: "first-contentful-paint", startTime: 83 }],
      });
    }
    disconnect() {}
  }
  new Function(
    "window",
    "document",
    "PerformanceObserver",
    "performance",
    navigationScript(origin),
  )(page, { addEventListener() {} }, Observer, {
    timeOrigin: 1000,
    getEntriesByType: () => [{ serverTiming: [
      { name: "eva-proxy", duration: 0.3 }, { name: "eva-upstream", duration: 5 },
    ] }],
    measure(name: string) {
      measures.push(name);
    },
  });
  expect(measures).toEqual(["eva-preview-navigation-to-paint"]);
  expect(messages.at(-1)).toEqual({
    data: { type: PREVIEW_FRAME_MESSAGE.paint, timeOrigin: 1000, paintMs: 83, proxyMs: 0.3, upstreamMs: 5 },
    target: origin,
  });
});
