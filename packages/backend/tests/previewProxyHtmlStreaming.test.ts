import type { installPreviewHooks } from "../preview-annotation-src/early";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { brotliCompress, gzipSync, gunzipSync, brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { PREVIEW_ANNOTATION_BOOTSTRAP, PREVIEW_ANNOTATION_SCRIPT } from "../convex/_sandbox_runtime/previewAnnotationScript.generated";
import { EventEmitter } from "node:events";
import { describe, expect, test } from "bun:test";
import {
  extractFunctionSource,
  previewProxySource,
} from "./_helpers/previewProxySource";

const INJECTION_TAG = "<script data-eva-preview-nav-sync>NAV</script>";

type ChunkSink = (chunk: Buffer) => boolean;

interface FakeClientRes {
  writeHead: (status: number, headers: Record<string, unknown>) => void;
  write: ChunkSink;
  end: (chunk?: Buffer | string) => void;
  once: (event: string, listener: () => void) => void;
  writes: Buffer[];
  writesBeforeEnd: number;
  headers: Record<string, unknown>;
  status: number;
  ended: boolean;
  flushed: boolean;
  flushHeaders: () => void;
  drain: () => void;
}

interface FakeUpstreamRes extends EventEmitter {
  headers: Record<string, string>;
  statusCode: number;
  paused: number;
  resumed: number;
  piped: unknown[];
}

type HandleUpstream = (upstreamRes: FakeUpstreamRes) => void;

const handleUpstreamFactory = new Function(
  "TAB_SKIP_PREFIX_RE",
  "BUFFER_WHOLE_HTML",
  "INJECTION_TAG",
  "targetPort",
  "VERCEL_HOST_SUFFIX",
  "STATIC_ASSET_RE",
  "isLoopbackRequest",
  "ACTIVITY_ENABLED",
  "route",
  "clientReq",
  "clientRes",
  [
    "const AUTH_PORT = targetPort;",
    "const requestStart = 0, upstreamStart = 1;",
    'const annotationUrl = "/__eva_preview_proxy/annotations.js?v=test";',
    "const injectionTag = INJECTION_TAG;",
    "const viteHints = new Map();",
    extractFunctionSource("function rememberViteRuntime("),
    extractFunctionSource("function compressPreviewAsset("),
    extractFunctionSource("function cachePreviewAsset("),
    'const NOVNC_CDN_RFB = "https://cdn.example.test/rfb.js";',
    'const ACTIVITY_SCRIPT_TAG = "<script data-eva-preview-activity>PING</script>";',
    extractFunctionSource("function isDocumentRequest(req) {"),
    extractFunctionSource("function insertBeforeHeadOrBodyClose(html, tag) {"),
    extractFunctionSource("function injectVisibilityPing(html) {"),
    extractFunctionSource("function stripModuleCrossorigin(html) {"),
    extractFunctionSource("function rewriteNovncModuleImports(html) {"),
    extractFunctionSource("function injectHtml(html) {"),
    extractFunctionSource("function prefixTabPath(value, tabPrefix) {"),
    extractFunctionSource("function rewriteTabHtml(html, tabPrefix) {"),
    extractFunctionSource(
      "function rewriteHtml(html, injects, tabPrefix, pings) {",
    ),
    extractFunctionSource("function rewriteLocationHeader(value, route) {"),
    extractFunctionSource("function rewriteSetCookie(value) {"),
    extractFunctionSource("function responseHeaders("),
    extractFunctionSource("function handleUpstream(upstreamRes) {"),
    "return handleUpstream;",
  ].join("\n\n"),
);

interface HarnessOptions {
  bufferWholeHtml?: boolean;
  pingPages?: boolean;
  requestHeaders?: Record<string, string>;
  acceptWrites?: boolean;
  injectionTag?: string;
}

function createHarness(options: HarnessOptions = {}) {
  const {
    bufferWholeHtml = false,
    acceptWrites = true,
    pingPages = false,
    requestHeaders = {},
    injectionTag = INJECTION_TAG,
  } = options;

  const drainListeners: Array<() => void> = [];
  const clientRes: FakeClientRes = {
    writes: [],
    writesBeforeEnd: -1,
    headers: {},
    status: 0,
    ended: false,
    flushed: false,
    flushHeaders() {
      clientRes.flushed = true;
    },
    writeHead(status, headers) {
      clientRes.status = status;
      clientRes.headers = headers;
    },
    write(chunk) {
      clientRes.writes.push(Buffer.from(chunk));
      return acceptWrites;
    },
    end(chunk) {
      clientRes.writesBeforeEnd = clientRes.writes.length;
      if (chunk !== undefined) clientRes.writes.push(Buffer.from(chunk));
      clientRes.ended = true;
    },
    once(event, listener) {
      if (event === "drain") drainListeners.push(listener);
    },
    drain() {
      for (const listener of drainListeners.splice(0)) listener();
    },
  };

  const handleUpstream: HandleUpstream = handleUpstreamFactory(
    /^\/(?:__tab\/|__convex|__eva_preview_proxy)/,
    bufferWholeHtml,
    injectionTag,
    3000,
    ".vercel.run",
    /^$/,
    () => false,
    pingPages,
    { port: 3000, path: "/", injects: true, tabPrefix: null },
    { headers: requestHeaders },
    clientRes,
  );

  function upstream(
    headers: Record<string, string> = { "content-type": "text/html" },
  ): FakeUpstreamRes {
    const piped: unknown[] = [];
    const res = Object.assign(new EventEmitter(), {
      headers,
      statusCode: 200,
      paused: 0,
      resumed: 0,
      piped,
      pause() {
        res.paused += 1;
      },
      resume() {
        res.resumed += 1;
      },
      pipe(destination: unknown) {
        res.piped.push(destination);
      },
    });
    return res;
  }

  return { clientRes, handleUpstream, upstream };
}

function received(clientRes: FakeClientRes): string {
  return Buffer.concat(clientRes.writes).toString("utf8");
}

describe("dev-server HTML streams through the preview proxy", () => {
  test("the shell reaches the client before upstream finishes", () => {
    const { clientRes, handleUpstream, upstream } = createHarness();
    const res = upstream();
    handleUpstream(res);

    expect(clientRes.flushed).toBe(true);
    res.emit("data", Buffer.from("<html><head><title>a</title></head><body>"));

    expect(clientRes.writes.length).toBeGreaterThan(0);
    expect(clientRes.ended).toBe(false);
    expect(received(clientRes)).toContain(INJECTION_TAG);
  });

  test("the script is injected once, at the head, and the tail is untouched", () => {
    const { clientRes, handleUpstream, upstream } = createHarness();
    const res = upstream();
    handleUpstream(res);

    res.emit("data", Buffer.from("<html><head><title>a</title></head>"));
    res.emit("data", Buffer.from("<body>shell"));
    res.emit("data", Buffer.from("<p>streamed later</p></body></html>"));
    res.emit("end");

    expect(received(clientRes)).toBe(
      `<html><head><title>a</title>${INJECTION_TAG}</head>` +
        "<body>shell<p>streamed later</p></body></html>",
    );
    expect(received(clientRes).split(INJECTION_TAG)).toHaveLength(2);
    expect(clientRes.ended).toBe(true);
  });

  test("a `</head>` split across chunks is still found", () => {
    const { clientRes, handleUpstream, upstream } = createHarness();
    const res = upstream();
    handleUpstream(res);

    for (const part of ["<html><he", "ad></he", "ad><body>x</body></html>"]) {
      res.emit("data", Buffer.from(part));
    }
    res.emit("end");

    expect(received(clientRes)).toBe(
      `<html><head>${INJECTION_TAG}</head><body>x</body></html>`,
    );
  });

  test("post-injection bytes are forwarded raw, so a split multi-byte character survives", () => {
    const { clientRes, handleUpstream, upstream } = createHarness();
    const res = upstream();
    handleUpstream(res);

    const tail = Buffer.from("<body>née 🎉</body>", "utf8");
    const splitAt = tail.indexOf(Buffer.from("🎉", "utf8")) + 2;

    res.emit("data", Buffer.from("<html><head></head>"));
    res.emit("data", tail.subarray(0, splitAt));
    res.emit("data", tail.subarray(splitAt));
    res.emit("end");

    expect(received(clientRes)).toBe(
      `<html><head>${INJECTION_TAG}</head>${tail.toString("utf8")}`,
    );
  });

  test("a document with no `</head>` falls back to whole-document injection", () => {
    const { clientRes, handleUpstream, upstream } = createHarness();
    const res = upstream();
    handleUpstream(res);

    res.emit("data", Buffer.from("<html><body>no head"));
    res.emit("data", Buffer.from("</body></html>"));
    expect(clientRes.writes).toHaveLength(0);
    res.emit("end");

    expect(received(clientRes)).toBe(
      `<html><body>no head${INJECTION_TAG}</body></html>`,
    );
  });

  test("a slow client pauses upstream and resumes on drain", () => {
    const { clientRes, handleUpstream, upstream } = createHarness({
      acceptWrites: false,
    });
    const res = upstream();
    handleUpstream(res);

    res.emit("data", Buffer.from("<html><head></head>"));
    res.emit("data", Buffer.from("<body>a</body>"));

    expect(res.paused).toBeGreaterThan(0);
    expect(res.resumed).toBe(0);
    clientRes.drain();
    expect(res.resumed).toBe(res.paused);
  });

  test("content-length is dropped, since injection changes the byte count", () => {
    const { clientRes, handleUpstream, upstream } = createHarness();
    handleUpstream(
      upstream({ "content-type": "text/html", "content-length": "42" }),
    );

    expect(clientRes.status).toBe(200);
    expect(clientRes.headers).not.toHaveProperty("content-length");
    expect(clientRes.headers["cache-control"]).toBe("no-store");
  });

  test("non-HTML responses are piped straight through", () => {
    const { clientRes, handleUpstream, upstream } = createHarness();
    const res = upstream({ "content-type": "application/json" });
    handleUpstream(res);

    res.emit("data", Buffer.from("{}"));
    expect(res.piped).toEqual([clientRes]);
    expect(clientRes.writes).toHaveLength(0);
  });

  test("gzipped HTML is not rewritten, since the proxy would corrupt it", () => {
    const { clientRes, handleUpstream, upstream } = createHarness();
    const res = upstream({
      "content-type": "text/html",
      "content-encoding": "gzip",
    });
    handleUpstream(res);

    expect(res.piped).toEqual([clientRes]);
  });
});

describe("desktop and editor HTML keeps whole-document buffering", () => {
  test("nothing is flushed until upstream ends", () => {
    const { clientRes, handleUpstream, upstream } = createHarness({
      bufferWholeHtml: true,
    });
    const res = upstream();
    handleUpstream(res);

    res.emit("data", Buffer.from("<html><head></head><body>a"));
    expect(clientRes.writes).toHaveLength(0);

    res.emit("data", Buffer.from("</body></html>"));
    res.emit("end");

    expect(clientRes.writesBeforeEnd).toBe(0);
    expect(received(clientRes)).toBe(
      `<html><head>${INJECTION_TAG}</head><body>a</body></html>`,
    );
  });

  test("the desktop and editor ports are the ones that buffer", () => {
    const definition = previewProxySource.slice(
      previewProxySource.indexOf("const BUFFER_WHOLE_HTML"),
      previewProxySource.indexOf(
        ";",
        previewProxySource.indexOf("const BUFFER_WHOLE_HTML"),
      ),
    );
    expect(definition).toContain("VERCEL_DESKTOP_INTERNAL_PORT");
    expect(definition).toContain("VERCEL_EDITOR_INTERNAL_PORT");
  });
});

describe("on-screen ping injection", () => {
  const PING_TAG = "<script data-eva-preview-activity>PING</script>";

  test("a document load gets the ping once, next to the nav-sync script", () => {
    const { clientRes, handleUpstream, upstream } = createHarness({
      pingPages: true,
      requestHeaders: { "sec-fetch-dest": "iframe" },
    });
    const res = upstream();
    handleUpstream(res);
    res.emit("data", Buffer.from("<html><head></head><body>x</body></html>"));
    res.emit("end");

    expect(received(clientRes)).toBe(
      `<html><head>${INJECTION_TAG}${PING_TAG}</head><body>x</body></html>`,
    );
  });

  test("an HTML fragment the app fetches itself is left alone", () => {
    const { clientRes, handleUpstream, upstream } = createHarness({
      pingPages: true,
      requestHeaders: { "sec-fetch-dest": "empty" },
    });
    const res = upstream();
    handleUpstream(res);
    res.emit("data", Buffer.from("<html><head></head><body>x</body></html>"));
    res.emit("end");

    expect(received(clientRes)).not.toContain(PING_TAG);
  });

  test("desktop and editor proxies inject it too (whole-document rewrite)", () => {
    const { clientRes, handleUpstream, upstream } = createHarness({
      bufferWholeHtml: true,
      pingPages: true,
      requestHeaders: { "sec-fetch-dest": "iframe" },
    });
    const res = upstream();
    handleUpstream(res);
    res.emit("data", Buffer.from("<html><head></head><body>x</body></html>"));
    res.emit("end");

    expect(received(clientRes)).toContain(`${PING_TAG}</head>`);
  });

  test("a proxy without activity reporting never injects it", () => {
    const { clientRes, handleUpstream, upstream } = createHarness({
      requestHeaders: { "sec-fetch-dest": "document" },
    });
    const res = upstream();
    handleUpstream(res);
    res.emit("data", Buffer.from("<html><head></head><body>x</body></html>"));
    res.emit("end");

    expect(received(clientRes)).not.toContain(PING_TAG);
  });

  test("a '$&' in the nav-sync script stays literal and the ping lands after it", () => {
    const navTag =
      '<script data-eva-preview-nav-sync>x.replace(/a/g, "\\\\$&");</script>';
    const { clientRes, handleUpstream, upstream } = createHarness({
      pingPages: true,
      requestHeaders: { "sec-fetch-dest": "iframe" },
      injectionTag: navTag,
    });
    const res = upstream();
    handleUpstream(res);
    res.emit("data", Buffer.from("<html><head></head><body>x</body></html>"));
    res.emit("end");

    expect(received(clientRes)).toBe(
      `<html><head>${navTag}${PING_TAG}</head><body>x</body></html>`,
    );
  });
});

test("startup hooks run before the annotation module resolves", async () => {
  const run = new Function(
    "window", "document", "navigator", "console", "load",
    PREVIEW_ANNOTATION_BOOTSTRAP.replace("import(", "load("),
  );
  const frame = {
    __evaPreviewParentOrigin: "https://eva.example",
    location: { origin: "https://preview.example" },
    fetch: async () => ({ status: 404 }),
  };
  const log = { log() {}, info() {}, error() {}, warn(..._args: string[]) {} };
  let started = false;
  const loaded = new Promise<void>((resolve, reject) => {
    run(frame, {}, {}, log, async () => ({
      evaPreviewAnnotationScript(hooks: ReturnType<typeof installPreviewHooks>) {
        started = true;
        try {
          expect(hooks.parentOrigin).toBe("https://eva.example");
          expect(hooks.CONSOLE_RING[0]?.text).toBe("startup");
          resolve();
        } catch (error) {
          reject(error);
        }
      },
    }));
  });
  expect(started).toBe(false);
  expect(frame.__evaPreviewParentOrigin).toBeUndefined();
  log.warn("startup");
  await loaded;
});

test("only immutable Vite runtime modules from the latest generation get hints", () => {
  const hints = new Map<string, number>();
  const remember = new Function(
    "viteHints", "path", "policy",
    extractFunctionSource("function rememberViteRuntime(") +
      'rememberViteRuntime({method:"GET",headers:{"sec-fetch-dest":"script"}},' +
      '{statusCode:200,headers:{"content-type":"text/javascript","cache-control":policy}},path);',
  );
  const deps = "/node_modules/.vite/deps/";
  const runtime = deps + "react.js?v=12345678";
  remember(hints, runtime, "private, immutable");
  remember(hints, deps + "other.js?v=12345678", "public, immutable");
  expect(hints.size).toBe(0);
  remember(hints, runtime, "public, immutable");
  expect(hints.has(runtime)).toBe(true);
  const next = deps + "react-dom_client.js?v=abcdef12";
  remember(hints, next, "public, immutable");
  expect([...hints.keys()]).toEqual([next]);
});

test("annotation preload preserves upstream links", () => {
  const { clientRes, handleUpstream, upstream } = createHarness();
  const appLink = "</app.js>; rel=modulepreload";
  handleUpstream(upstream({ "content-type": "text/html", link: appLink, "server-timing": "render;dur=5" }));
  expect(clientRes.headers["server-timing"]).toContain("render;dur=5, eva-proxy;dur=1.00, eva-upstream;dur=");
  expect(clientRes.headers.link).toEqual([
    appLink,
    "</__eva_preview_proxy/annotations.js?v=test>; rel=modulepreload; fetchpriority=low",
  ]);
});

test("asset compression negotiation leaves document rewriting intact", () => {
  const headers = new Function(
    "dest",
    extractFunctionSource("function requestHeaders(") +
      'return requestHeaders({"sec-fetch-dest": dest, "accept-encoding": "br, gzip"}, 3000);',
  );
  expect(headers("script")["accept-encoding"]).toBe("br, gzip");
  expect(headers("iframe")["accept-encoding"]).toBe("identity");
  expect(headers("document")["accept-encoding"]).toBe("identity");
});

test("annotations are privately cacheable with gzip and identity variants", () => {
  const serve = new Function(
    "ANNOTATION_SCRIPT",
    "gzipSync",
    "encoding",
    "brotliCompressSync",
    "constants",
    "const HTML2CANVAS_SCRIPT = null; const COMMENTS_UI_SCRIPT = null; const scriptVariants = new Map();" +
      extractFunctionSource("function servePreviewScript(") +
      `let headers, body;
       servePreviewScript({ headers: { "accept-encoding": encoding } }, {
         writeHead(status, values) { headers = values; },
         end(value) { body = value; },
       }, ANNOTATION_SCRIPT);
       return { headers, body };`,
  );
  const br = serve(PREVIEW_ANNOTATION_SCRIPT, gzipSync, "br, gzip", brotliCompressSync, constants);
  expect(br.headers["content-encoding"]).toBe("br");
  expect(brotliDecompressSync(br.body).toString()).toBe(PREVIEW_ANNOTATION_SCRIPT);
  const compressed = serve(PREVIEW_ANNOTATION_SCRIPT, gzipSync, "gzip");
  expect(compressed.headers["cache-control"]).toContain("private");
  expect(compressed.headers.vary).toBe("Accept-Encoding");
  expect(compressed.headers["content-encoding"]).toBe("gzip");
  expect(gunzipSync(compressed.body).toString()).toBe(
    PREVIEW_ANNOTATION_SCRIPT,
  );
  const plain = serve(PREVIEW_ANNOTATION_SCRIPT, gzipSync, "gzip;q=0");
  expect(plain.headers["content-encoding"]).toBeUndefined();
  expect(plain.body).toBe(PREVIEW_ANNOTATION_SCRIPT);
});

test("a fragmented head is rewritten once even with byte-sized chunks", () => {
  const { clientRes, handleUpstream, upstream } = createHarness();
  const res = upstream();
  handleUpstream(res);
  const start = "<html><head><title>caf\u00e9</title>";
  for (const byte of Buffer.from(start + "</head>"))
    res.emit("data", Buffer.from([byte]));
  expect(received(clientRes)).toBe(start + INJECTION_TAG + "</head>");
  res.emit("end");
});

test("only versioned public build assets get a private immutable cache fallback", () => {
  const apply = new Function(
    "req",
    "upstream",
    "headers",
    "path",
    extractFunctionSource("function cachePreviewAsset(") +
      "return cachePreviewAsset(req, upstream, headers, path);",
  );
  const policy = (path: string, extras: Record<string, string> = {}) => {
    const headers: Record<string, string> = {
      "content-type": "text/javascript",
      ...extras,
    };
    apply(
      { method: "GET", headers: { "sec-fetch-dest": "script" } },
      { statusCode: 200, headers },
      headers,
      path,
    );
    return headers["cache-control"];
  };
  const asset = "/assets/main-123456abcdef.js";
  expect(policy(asset)).toContain("immutable");
  expect(policy("/node_modules/.vite/deps/react.js?v=1234abcd")).toContain(
    "private",
  );
  expect(policy("/src/index.ts?t=1000")).toBeUndefined();
  expect(policy("/src/app.js", { etag: "v1" })).toBe("private, no-cache");
  expect(policy(asset, { "cache-control": "no-store" })).toBe("no-store");
  expect(policy(asset, { "set-cookie": "session=x" })).toBeUndefined();
  expect(policy(asset, { "content-type": "text/html" })).toBeUndefined();
});

test("compress only large unencoded JS and CSS with the best accepted encoding", () => {
  const compress = new Function(
    "req",
    "res",
    "headers",
    extractFunctionSource("function compressPreviewAsset(") +
      "return compressPreviewAsset(req, res, headers);",
  );
  const apply = (extra: Record<string, string> = {}, encoding = "br, gzip") => {
    const headers: Record<string, string> = {
      "content-type": "text/javascript; charset=utf-8",
      "content-length": "8000",
      etag: '"original"',
      ...extra,
    };
    const enabled = compress(
      {
        method: "GET",
        headers: { "accept-encoding": encoding, "sec-fetch-dest": "script" },
      },
      { statusCode: 200, headers },
      headers,
    );
    return { enabled, headers };
  };
  const { enabled, headers } = apply();
  expect(enabled).toBe(true);
  expect(headers["content-length"]).toBeUndefined();
  expect(headers.etag).toBe('W/"original"');
  expect(headers["content-encoding"]).toBe("br");
  expect(apply({}, "br;q=0, gzip").headers["content-encoding"]).toBe("gzip");
  expect(apply({}, "gzip;q=0.9, br;q=0.2").headers["content-encoding"]).toBe("gzip");
  expect(apply({}, "br;q=0, gzip;q=0").enabled).toBe(false);
  expect(apply({ "set-cookie": "user=1" }).enabled).toBe(false);
  expect(apply({ "cache-control": "no-store" }).enabled).toBe(false);
  expect(headers.vary).toBe("Accept-Encoding");
  expect(apply({ "content-type": "text/css" }).enabled).toBe(true);
  expect(apply({ "content-encoding": "br" }).enabled).toBe(false);
  expect(apply({ "cache-control": "no-transform" }).enabled).toBe(false);
  expect(apply({ "content-length": "256" }).enabled).toBe(false);
  expect(apply({}, "gzip;q=0").enabled).toBe(false);
  expect(apply({ "content-type": "text/html" }).enabled).toBe(false);
});

test("Brotli reuses simultaneous and repeated assets, but sees same-length edits", async () => {
  let encodes = 0;
  const send = new Function(
    "crypto", "constants", "promisify", "brotliCompress", "appCookies",
    extractFunctionSource("function createAssetSender(") + "return createAssetSender();",
  )(
    { createHash }, constants, promisify,
    (...args: Parameters<typeof brotliCompress>) => {
      encodes++;
      return brotliCompress(...args);
    },
    () => "",
  );
  async function request(text: string) {
    const data = Buffer.from(text.repeat(8192));
    const upstream = {
      headers: { "content-length": String(data.length) },
      async *[Symbol.asyncIterator]() { yield data; },
    };
    let body = Buffer.alloc(0);
    await send({ headers: {} }, upstream, {
      end(chunk: Buffer) { body = Buffer.from(chunk); },
      destroy(error: Error) { throw error; },
    }, "br");
    expect(brotliDecompressSync(body).equals(data)).toBe(true);
  }
  await Promise.all([request("a"), request("a")]);
  await request("a");
  expect(encodes).toBe(1);
  await request("b");
  expect(encodes).toBe(2);
});
