"use node";

import { gzipSync } from "node:zlib";
import { PROXY_HASH, PROXY_TEMPLATE } from "./previewProxy.generated";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { JWK } from "jose";
import {
  SANDBOX_ENGAGEMENT_INPUT_EVENTS,
} from "@eva/shared";
import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import type { SandboxHandle } from "../_sandbox/provider";
import { execHandle } from "./helpers";
import { writeSandboxFile } from "./sandboxFiles";
import {
  PREVIEW_GRANT_AUDIENCE,
  PREVIEW_GRANT_ISSUER,
  PREVIEW_GRANT_PARAM,
  PREVIEW_SESSION_COOKIE,
  PREVIEW_SESSION_TTL_SECONDS,
} from "../previewGrantConfig";
import { PREVIEW_ANNOTATION_BOOTSTRAP, PREVIEW_ANNOTATION_SCRIPT } from "./previewAnnotationScript.generated";
import { PREVIEW_HTML2CANVAS_SCRIPT } from "./html2canvasScript.generated";
import { PREVIEW_COMMENTS_UI_PATH } from "@eva/shared/previewCommentsUi";
import { VERCEL_PREVIEW_PROXY_PORT } from "./vercelAppPorts";

export { VERCEL_PREVIEW_PROXY_PORT };

const PROXY_PORT_MIN = 9000;
const PROXY_PORT_MAX = 9999;
const PROXY_PORT_COUNT = PROXY_PORT_MAX - PROXY_PORT_MIN + 1;
/** noVNC/websockify listens here; auth proxy owns exposed 6080. */
export const VERCEL_DESKTOP_INTERNAL_PORT = 16080;
/** code-server listens here; auth proxy owns exposed 8080. */
export const VERCEL_EDITOR_INTERNAL_PORT = 18080;
const HEALTH_PATH = "/__eva_preview_proxy/health";
/**
 * Path prefix that forwards to an arbitrary in-sandbox port:
 * `/__tab/<port>/…` → `127.0.0.1:<port>/…`. Custom tabs (e.g. Supabase Studio
 * on 54323) use it so they share the single exposed proxy port with Preview
 * instead of restarting the proxy onto their own upstream.
 */
export const PREVIEW_TAB_PREFIX = "/__tab";
/**
 * Changes with the proxy code and every script it serves, so the next preview
 * load relaunches a proxy that an older deploy started. A hand-bumped version
 * was missed once (#2139) and left new-tab comments broken on running sandboxes.
 */
export const SCRIPT_VERSION = createHash("sha256")
  .update(
    [
      PROXY_HASH,
      PREVIEW_ANNOTATION_BOOTSTRAP,
      PREVIEW_ANNOTATION_SCRIPT,
      PREVIEW_HTML2CANVAS_SCRIPT,
    ].join("\0"),
  )
  .digest("hex")
  .slice(0, 16);

const ACTIVITY_HEARTBEAT_INTERVAL_MS = 60_000;

interface PreviewProxyAuthParams {
  publicKeyJwk: JWK;
  sandboxId: string;
  repoId: string;
  webAppUrl: string;
  inject: boolean;
  authPort?: number;
  sessionSecret: string;
  activityUrl?: string;
  activityHmac?: string;
  commentsUiUrl?: string;
}

function isPort(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= 65535;
}

function previewProxyPortCandidates(targetPort: number): number[] {
  const start = PROXY_PORT_MIN + (targetPort % PROXY_PORT_COUNT);
  const candidates: number[] = [];

  for (let offset = 0; offset < PROXY_PORT_COUNT; offset += 1) {
    const candidate =
      PROXY_PORT_MIN + ((start - PROXY_PORT_MIN + offset) % PROXY_PORT_COUNT);
    if (candidate !== targetPort) {
      candidates.push(candidate);
    }
  }

  return candidates;
}

async function listListeningPorts(
  sandbox: SandboxHandle,
): Promise<Set<number>> {
  const ports = new Set<number>();
  try {
    const output = await execHandle(
      sandbox,
      "(ss -ltnH 2>/dev/null || netstat -ltn 2>/dev/null || true) | awk '{print $4}'",
      5,
      "/tmp",
    );
    for (const line of output.split(/\r?\n/)) {
      const match = line.trim().match(/:(\d+)$/);
      if (!match?.[1]) continue;

      const port = Number(match[1]);
      if (isPort(port)) {
        ports.add(port);
      }
    }
  } catch {
    return ports;
  }
  return ports;
}

async function resolvePreviewProxyPort(
  sandbox: SandboxHandle,
  targetPort: number,
  fixedProxyPort?: number,
  justResumed = false,
): Promise<{ port: number; running: boolean }> {
  if (fixedProxyPort !== undefined) {
    if (!isPort(fixedProxyPort) || fixedProxyPort === targetPort) {
      throw new Error(`Invalid fixed preview proxy port: ${fixedProxyPort}`);
    }
    return {
      port: fixedProxyPort,
      running: await proxyAlreadyRunning(sandbox, targetPort, fixedProxyPort, justResumed),
    };
  }

  const candidates = previewProxyPortCandidates(targetPort);
  const listeningPorts = await listListeningPorts(sandbox);

  for (const candidate of candidates) {
    if (!listeningPorts.has(candidate)) continue;
    if (await proxyAlreadyRunning(sandbox, targetPort, candidate)) {
      return { port: candidate, running: true };
    }
  }

  for (const candidate of candidates) {
    if (!listeningPorts.has(candidate)) {
      return { port: candidate, running: await proxyAlreadyRunning(sandbox, targetPort, candidate) };
    }
  }

  throw new Error(
    `No available preview proxy port in ${PROXY_PORT_MIN}-${PROXY_PORT_MAX}`,
  );
}

function compactProxy(source: TemplateStringsArray, ...values: (string | number)[]) {
  const hash = createHash("sha256").update(source.raw.join("\0")).digest("hex");
  if (hash !== PROXY_HASH) return String.raw(source, ...values);
  return PROXY_TEMPLATE.replace(/__EVA_SLOT_(\d+)__/g, (_, index) => "(" + values[Number(index)] + ")");
}

export function buildPreviewProxyScript(params: PreviewProxyAuthParams): string {
  return compactProxy`
import http from "node:http";
import net from "node:net";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { gzipSync, createGzip, createBrotliCompress, brotliCompress, brotliCompressSync, constants } from "node:zlib";
import { pipeline } from "node:stream";

// The proxy runs detached with no supervisor: one uncaught throw (a socket
// error event with no listener, say) would kill it and take the preview down
// until something relaunches it. Log and keep serving instead.
process.on("uncaughtException", (err) => {
  console.error("Eva preview proxy: uncaught exception", err);
});
process.on("unhandledRejection", (err) => {
  console.error("Eva preview proxy: unhandled rejection", err);
});

const targetPort = Number(process.env.EVA_PREVIEW_TARGET_PORT || "0");
const proxyPort = Number(process.env.EVA_PREVIEW_PROXY_PORT || "0");
const healthPath = "/__eva_preview_proxy/health";
const html2canvasPath = "/__eva_preview_proxy/html2canvas.js";
// The preview-comments token of a direct link: the grant carries it, the proxy
// keeps it in an HttpOnly cookie, and the in-page toolbar reads it from here.
const commentsPath = "/__eva_preview_proxy/eva-comments";
const COMMENTS_COOKIE = "__eva_preview_comments";
// The on-screen ping (idle pause) is served from here and posts to the next
// path; see visibilityPingScript. A same-origin file passes any 'self' CSP
// (code-server's webviews, apps with a <meta> CSP) where an inline one may not.
const annotationPath = "/__eva_preview_proxy/annotations.js";
const activityScriptPath = "/__eva_preview_proxy/activity.js";
const activityPingPath = "/__eva_preview_proxy/active";
const HTML2CANVAS_SCRIPT = ${JSON.stringify(PREVIEW_HTML2CANVAS_SCRIPT).replace(/`/g, "\\`")};
// Eva's comment card, drawer and thread popover for a direct link, loaded by
// the toolbar on first use. The proxy does not carry it (it is large and most
// previews never open comments): it fetches it from Eva once, keeps it in
// memory and serves it from the page's own origin, so a page CSP allows it.
// Its URL has no version, so the page revalidates it by ETag.
const commentsUiPath = ${JSON.stringify(PREVIEW_COMMENTS_UI_PATH)};
const COMMENTS_UI_URL = ${JSON.stringify(params.commentsUiUrl ?? "")};
let COMMENTS_UI_SCRIPT = "";
let COMMENTS_UI_ETAG = "";
let commentsUiLoad = null;
function loadCommentsUi() {
  if (COMMENTS_UI_SCRIPT) return Promise.resolve(COMMENTS_UI_SCRIPT);
  if (!COMMENTS_UI_URL) return Promise.reject(new Error("No comments UI URL"));
  commentsUiLoad ??= fetch(COMMENTS_UI_URL, { signal: AbortSignal.timeout(15000) })
    .then((response) => {
      if (!response.ok) throw new Error("Comments UI fetch failed: " + response.status);
      return response.text();
    })
    .then((text) => {
      COMMENTS_UI_SCRIPT = text;
      COMMENTS_UI_ETAG = '"' + crypto.createHash("sha256").update(text).digest("hex").slice(0, 16) + '"';
      return text;
    })
    .finally(() => { commentsUiLoad = null; });
  return commentsUiLoad;
}

if (!Number.isInteger(targetPort) || targetPort <= 0 || targetPort > 65535) {
  throw new Error("Invalid EVA_PREVIEW_TARGET_PORT");
}

if (!Number.isInteger(proxyPort) || proxyPort <= 0 || proxyPort > 65535) {
  throw new Error("Invalid EVA_PREVIEW_PROXY_PORT");
}

// ---------------------------------------------------------------------------
// Preview authentication is required on every external connection.
// ---------------------------------------------------------------------------
const PUBLIC_KEY_JWK = ${JSON.stringify(params.publicKeyJwk)};
const SANDBOX_ID = ${JSON.stringify(params.sandboxId)};
const REPO_ID = ${JSON.stringify(params.repoId)};
const WEB_APP_URL = ${JSON.stringify(params.webAppUrl)};
const EXPECTED_ISS = ${JSON.stringify(PREVIEW_GRANT_ISSUER)};
const EXPECTED_AUD = ${JSON.stringify(PREVIEW_GRANT_AUDIENCE)};
const SESSION_COOKIE = ${JSON.stringify(PREVIEW_SESSION_COOKIE)};
const GRANT_PARAM = ${JSON.stringify(PREVIEW_GRANT_PARAM)};
const SESSION_TTL_SECONDS = ${PREVIEW_SESSION_TTL_SECONDS};
const INJECT_ENABLED = ${params.inject ? "true" : "false"};
const SCRIPT_VERSION = ${JSON.stringify(SCRIPT_VERSION)};
// Activity heartbeat (idle pause). Only external (non-loopback) requests count:
// the agent's own in-sandbox browser is covered by its open turn, and must not
// keep a sandbox awake after the turn ends. Browser traffic to pages that carry
// the on-screen ping does not count by itself: a hidden tab still polls and
// reconnects, which kept task 262 awake for hours with nobody watching.
const ACTIVITY_URL = ${JSON.stringify(params.activityUrl ?? "")};
const ACTIVITY_HMAC = process.env.EVA_PROXY_ACTIVITY_HMAC || "";
const ACTIVITY_INTERVAL_MS = ${ACTIVITY_HEARTBEAT_INTERVAL_MS};
const ACTIVITY_ENABLED = ACTIVITY_URL.length > 0 && ACTIVITY_HMAC.length > 0;
let activityPending = false;
let activityLastSentAt = 0;
// Clerk user of the latest counted request (from the proxy session cookie), so
// Eva can show who kept the sandbox awake. Empty for anonymous API clients.
let activitySubject = "";

function postActivityHeartbeat() {
  activityLastSentAt = Date.now();
  const body = new URLSearchParams();
  body.set("sandboxId", SANDBOX_ID);
  body.set("hmac", ACTIVITY_HMAC);
  if (activitySubject) body.set("subject", activitySubject);
  fetch(ACTIVITY_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  }).catch(function handleActivityError(err) {
    console.error("Eva preview proxy: activity heartbeat failed", err);
  });
}

// Called for every counted external request. Sends immediately when the
// last heartbeat is older than the interval, otherwise marks the interval
// tick to send one - so steady traffic costs one POST a minute.
function noteExternalActivity(subject) {
  if (!ACTIVITY_ENABLED) return;
  if (subject) activitySubject = subject;
  if (Date.now() - activityLastSentAt >= ACTIVITY_INTERVAL_MS) {
    activityPending = false;
    postActivityHeartbeat();
    return;
  }
  activityPending = true;
}

if (ACTIVITY_ENABLED) {
  const activityTimer = setInterval(function flushActivity() {
    if (!activityPending) return;
    activityPending = false;
    postActivityHeartbeat();
  }, ACTIVITY_INTERVAL_MS);
  // Never keep the process alive on our own account.
  if (typeof activityTimer.unref === "function") activityTimer.unref();
}
if (!PUBLIC_KEY_JWK || !WEB_APP_URL) throw new Error("Missing preview authentication configuration");
// Port shown to /preview-auth and matched against grant claims. May differ from
// targetPort when the proxy fronts an internal-only upstream (Vercel desktop).
const AUTH_PORT = ${params.authPort ?? "null"} ?? targetPort;
// Desktop (noVNC) and editor (code-server) HTML needs whole-document rewrites;
// dev-server HTML is streamed with head-only injection so upstream streaming
// (e.g. Next.js partial prerendering) reaches the browser incrementally.
const BUFFER_WHOLE_HTML =
  targetPort === ${VERCEL_DESKTOP_INTERNAL_PORT} ||
  targetPort === ${VERCEL_EDITOR_INTERNAL_PORT};

const PUBLIC_KEY = crypto.createPublicKey({ key: PUBLIC_KEY_JWK, format: "jwk" });
// Secret for the proxy's own session cookie. The proxy only holds the grant's
// public key (cannot mint long-lived grants), so it exchanges a validated
// short-lived grant for an HMAC session cookie it can verify itself. Convex
// supplies per-port key material. A new proxy invalidates old cookies.
const sessionKey = Buffer.from(process.env.EVA_PROXY_SESSION_SECRET || "", "hex");
const SESSION_SECRET = crypto.createHmac("sha256", sessionKey).update(crypto.randomBytes(32)).digest();
delete process.env.EVA_PROXY_SESSION_SECRET;
delete process.env.EVA_PROXY_ACTIVITY_HMAC;
if (sessionKey.length < 32) throw new Error("Missing preview session secret");
const redeemedGrants = new Map();

function b64urlToBuf(s) {
  let v = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (v.length % 4) v += "=";
  return Buffer.from(v, "base64");
}

function bufToB64url(buf) {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (!k) continue;
    out[k] = part.slice(idx + 1).trim();
  }
  return out;
}

// Verifies an ES256 grant JWT. JOSE signatures are raw r||s (IEEE P-1363), not
// the DER form node:crypto defaults to, hence dsaEncoding.
function verifyGrant(token) {
  if (!PUBLIC_KEY) return null;
  try {
    const parts = String(token).split(".");
    if (parts.length !== 3) return null;
    const signingInput = Buffer.from(parts[0] + "." + parts[1]);
    const ok = crypto.verify(
      "sha256",
      signingInput,
      { key: PUBLIC_KEY, dsaEncoding: "ieee-p1363" },
      b64urlToBuf(parts[2]),
    );
    if (!ok) return null;
    const payload = JSON.parse(b64urlToBuf(parts[1]).toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= now) return null;
    if (payload.iss !== EXPECTED_ISS) return null;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (aud.indexOf(EXPECTED_AUD) === -1) return null;
    if (payload.sandboxId !== SANDBOX_ID) return null;
    // A grant opens only the port it was minted for.
    if (payload.port !== AUTH_PORT) return null;
    if (typeof payload.jti !== "string" || !payload.jti) return null;
    // The desktop proxy also authenticates the noVNC upgrade with this grant.
    if (AUTH_PORT !== 6080) {
      for (const [id, exp] of redeemedGrants) {
        if (exp <= now) redeemedGrants.delete(id);
      }
      if (redeemedGrants.has(payload.jti)) return null;
      redeemedGrants.set(payload.jti, payload.exp);
    }
    return payload;
  } catch {
    return null;
  }
}

function signSession(payload) {
  const body = bufToB64url(Buffer.from(JSON.stringify(payload)));
  const mac = bufToB64url(
    crypto.createHmac("sha256", SESSION_SECRET).update(body).digest(),
  );
  return body + "." + mac;
}

function verifySession(token) {
  try {
    const parts = String(token).split(".");
    if (parts.length !== 2) return null;
    const expected = bufToB64url(
      crypto.createHmac("sha256", SESSION_SECRET).update(parts[0]).digest(),
    );
    const a = Buffer.from(parts[1]);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(b64urlToBuf(parts[0]).toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= now) return null;
    if (payload.sandboxId !== SANDBOX_ID) return null;
    return payload;
  } catch {
    return null;
  }
}

// HTML interstitial for unauthenticated document loads. Vercel terminates TLS
// at its edge and exposes each port on its own subdomain before this process
// ever sees the request, so the proxy cannot know its own browser-facing URL.
// We therefore compute the return URL in the browser from location.href, which
// is the real external preview origin, and embed the server-known port + ids.
function buildAuthBootstrapHtml() {
  const base =
    WEB_APP_URL +
    "/preview-auth?sandbox=" + encodeURIComponent(SANDBOX_ID) +
    "&repo=" + encodeURIComponent(REPO_ID) +
    "&port=" + encodeURIComponent(String(AUTH_PORT)) +
    "&return=";
  const inline =
    "var u=new URL(location.href);" +
    "u.searchParams.delete(" + JSON.stringify(GRANT_PARAM) + ");" +
    "location.replace(" + JSON.stringify(base) +
    "+encodeURIComponent(u.toString()));";
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    "<title>Sign in to preview</title>" +
    "<script>" + inline + "</scr" + "ipt></head>" +
    "<body><noscript>Open this preview from Eva to sign in.</noscript>" +
    "</body></html>"
  );
}

// noVNC's vnc_lite.html loads RFB via <script type="module" crossorigin="anonymous">,
// which intentionally omits cookies on ./core/rfb.js. Without an exception those
// module fetches 401 and the page never leaves the default "Loading" status.
// Static assets are public open-source files; HTML documents and WebSockets stay gated.
const STATIC_ASSET_RE =
  /\.(?:js|mjs|cjs|css|map|svg|png|jpe?g|gif|ico|webp|woff2?|ttf|otf|wasm)(?:\?|$)/i;

// Returns true if the request is authorized and may proceed. Returns false when
// it has already written a response (cookie-set redirect, login redirect, 401).
function isLoopbackRequest(req) {
  const addr = req.socket && req.socket.remoteAddress;
  return (
    addr === "127.0.0.1" ||
    addr === "::1" ||
    addr === "::ffff:127.0.0.1"
  );
}

// Fetch metadata headers are sent by every current browser and by no plain
// HTTP client (curl, webhooks, SDKs), so they split "a tab" from "a caller".
function isBrowserRequest(req) {
  return Boolean(req.headers["sec-fetch-mode"]);
}

// Only top-level and iframe documents get the ping - never an HTML fragment an
// app fetches and parses itself.
function isDocumentRequest(req) {
  const dest = req.headers["sec-fetch-dest"];
  return dest === "document" || dest === "iframe";
}

// Whether an authorized external request resets the idle clock by itself.
// Browser traffic never does: every proxied document (dev server, custom tab,
// editor, desktop) carries the on-screen ping, which needs recent input.
function countsAsActivity(req) {
  if (isLoopbackRequest(req)) return false;
  return !isBrowserRequest(req);
}

// Clerk user behind the request's proxy session cookie, or "" when none.
function requestSubject(req) {
  // Reuse only this request's verified claims for activity attribution.
  const payload = req.evaSession;
  return payload && typeof payload.sub === "string" ? payload.sub : "";
}

function authorize(clientReq, clientRes) {
  // In-sandbox clients (Inngest, BASE_APP_URL, agent-browser) hit the proxy on
  // exposed 3000 via localhost - must not require a preview grant.
  if (isLoopbackRequest(clientReq)) return true;

  let parsed = null;
  try {
    parsed = new URL(
      clientReq.url || "/",
      "https://" + (clientReq.headers["host"] || "127.0.0.1"),
    );
  } catch {}

  const isGet = (clientReq.method || "GET").toUpperCase() === "GET";
  if (AUTH_PORT === 6080 && isGet && parsed && STATIC_ASSET_RE.test(parsed.pathname)) {
    return true;
  }

  const cookies = parseCookies(clientReq.headers["cookie"]);
  const session = cookies[SESSION_COOKIE];
  clientReq.evaSession = session ? verifySession(session) : null;
  const hasSession = Boolean(clientReq.evaSession);

  // The grant is a short-lived bearer token, so it must never stay in the
  // browser-facing URL. Eva mints a fresh one on every preview load, so a GET
  // that already has a session still 302s to the clean URL; otherwise the
  // iframe (and any link the app builds from location) keeps the token.
  // A valid grant on a GET re-sets both cookies even over a live session, so
  // reloading the link replaces a stale or missing comments token.
  const grant = parsed ? parsed.searchParams.get(GRANT_PARAM) : null;
  if (grant && parsed) {
    const verified = verifyGrant(grant);
    const claims = hasSession && !isGet ? null : verified;
    if (claims || (hasSession && isGet)) {
      parsed.searchParams.delete(GRANT_PARAM);
      const headers = {
        location: parsed.pathname + parsed.search + parsed.hash,
        "referrer-policy": "no-referrer",
        "cache-control": "no-store",
      };
      if (claims) {
        const now = Math.floor(Date.now() / 1000);
        const token = signSession({
          sandboxId: SANDBOX_ID,
          sub: typeof claims.sub === "string" ? claims.sub : "",
          exp: now + SESSION_TTL_SECONDS,
        });
        const cookieAttrs =
          "; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=" +
          String(SESSION_TTL_SECONDS);
        const setCookies = [SESSION_COOKIE + "=" + token + cookieAttrs];
        // Only a verified grant reaches here, so these claims came from Eva.
        if (
          typeof claims.ct === "string" &&
          typeof claims.site === "string" &&
          typeof claims.cloud === "string"
        ) {
          setCookies.push(
            COMMENTS_COOKIE + "=" +
              bufToB64url(
                Buffer.from(JSON.stringify({
                  token: claims.ct,
                  site: claims.site,
                  cloud: claims.cloud,
                })),
              ) +
              cookieAttrs,
          );
        }
        headers["set-cookie"] = setCookies;
      }
      clientRes.writeHead(302, headers);
      clientRes.end();
      return false;
    }
  }
  if (hasSession) return true;

  const accept = String(clientReq.headers["accept"] || "");
  if (isGet && accept.indexOf("text/html") !== -1) {
    clientRes.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    });
    clientRes.end(buildAuthBootstrapHtml());
  } else {
    clientRes.writeHead(401, { "content-type": "text/plain" });
    clientRes.end("Unauthorized");
  }
  return false;
}

// Convex's browser client opens a raw WebSocket and cannot attach the preview
// auth token, so it can never follow the cross-origin auth redirect to a
// separate preview origin for the Convex ports. Instead the client points at this
// same (already-authenticated) preview origin under /__convex, and the proxy
// forwards those requests to the local Convex backend. /__convex-site maps to
// the Convex HTTP-actions port the same way.
//
// /__tab/<port> generalises that to any in-sandbox port, so user-defined custom
// tabs (Supabase Studio on 54323, say) share this one exposed proxy port with
// the Preview tab rather than fighting over it.
const CONVEX_PORT = 3210;
const CONVEX_SITE_PORT = 3211;
const CONVEX_PREFIX = "/__convex";
const CONVEX_SITE_PREFIX = "/__convex-site";
const TAB_PREFIX = ${JSON.stringify(PREVIEW_TAB_PREFIX)};

// Returns the path with the prefix stripped (always leading-slashed), or null
// when "url" is not the prefix or a "/", "?", "#" delimited sub-path of it.
function matchPrefix(url, prefix) {
  if (url === prefix) return "/";
  if (!url.startsWith(prefix)) return null;
  const next = url[prefix.length];
  if (next !== "/" && next !== "?" && next !== "#") return null;
  const rest = url.slice(prefix.length);
  return next === "/" ? rest : "/" + rest;
}

// Matches "/__tab/<port>" (+ optional "/", "?" or "#" tail) and returns the tab
// route, or null when the port is missing, malformed, out of range or the proxy
// itself (which would loop back into us). Null falls through to the default.
function matchTabPrefix(url) {
  const rest = matchPrefix(url || "/", TAB_PREFIX);
  if (rest === null) return null;
  const digits = /^\/(\d{1,5})(?=$|[\/?#])/.exec(rest);
  if (digits === null) return null;
  const port = Number(digits[1]);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  if (port === proxyPort) return null;
  const tail = rest.slice(digits[0].length);
  const path = tail === "" ? "/" : tail[0] === "/" ? tail : "/" + tail;
  return {
    port: port,
    path: path,
    injects: false,
    tabPrefix: TAB_PREFIX + "/" + String(port),
  };
}

// Maps an incoming request URL to an upstream port + stripped path. Anything
// outside the Convex / tab prefixes goes to the dev server and
// gets HTML injection.
function resolveRoute(url) {
  const u = url || "/";
  const siteMatch = matchPrefix(u, CONVEX_SITE_PREFIX);
  if (siteMatch !== null) {
    return {
      port: CONVEX_SITE_PORT,
      path: siteMatch,
      injects: false,
      tabPrefix: null,
    };
  }
  const convexMatch = matchPrefix(u, CONVEX_PREFIX);
  if (convexMatch !== null) {
    return {
      port: CONVEX_PORT,
      path: convexMatch,
      injects: false,
      tabPrefix: null,
    };
  }
  const tabMatch = matchTabPrefix(u);
  if (tabMatch !== null) {
    return tabMatch;
  }
  return {
    port: targetPort,
    path: u,
    injects: INJECT_ENABLED,
    tabPrefix: null,
  };
}

// Tab apps (Supabase Studio, say) request root-absolute assets - /_next/...,
// /api/... - that carry no prefix and would otherwise hit the dev server. The
// Referer of the tab page says which port they belong to. This also covers the
// asset loads after a pushState navigation moves the iframe URL off the prefix
// (fixing the iframe URL itself is out of scope).
function resolveRouteWithReferer(url, headers) {
  const route = resolveRoute(url);
  if (route.tabPrefix !== null || route.port !== targetPort) return route;
  const referer = headers ? headers["referer"] : null;
  if (!referer) return route;
  try {
    const tab = matchTabPrefix(new URL(String(referer)).pathname);
    if (tab === null) return route;
    return {
      port: tab.port,
      path: route.path,
      injects: false,
      tabPrefix: tab.tabPrefix,
    };
  } catch {
    return route;
  }
}

// Upstream apps set their session cookies with the browser's SameSite=Lax
// default, which cross-site iframes (Eva web app -> *.vercel.run preview
// origin) silently drop - so signing in to the previewed app only worked when
// opened top-level in a new tab. Rewrite Set-Cookie with the same attributes
// the proxy's own session cookie uses (SameSite=None; Secure; Partitioned) so
// the app's sign-in works inside the preview iframe. Domain= is stripped: the
// upstream only knows its localhost host, which would pin the cookie to a
// host the browser never sees. Every rewrite is paired with an
// unpartitionedCookieDeletion of the same cookie (see below).
function rewriteSetCookie(value) {
  const parts = String(value).split(";");
  const kept = [parts[0]];
  for (let i = 1; i < parts.length; i += 1) {
    const attr = parts[i].trim();
    if (!attr) continue;
    const lower = attr.toLowerCase();
    if (lower.startsWith("samesite")) continue;
    if (lower.startsWith("domain")) continue;
    if (lower === "secure" || lower === "partitioned") continue;
    kept.push(attr);
  }
  return kept.join("; ") + "; Secure; SameSite=None; Partitioned";
}

// Same-name partitioned and unpartitioned cookies are distinct cookies to the
// browser (CHIPS) and are both sent in the Cookie header. A cookie the app
// wrote client-side via document.cookie is unpartitioned; once the proxy
// rewrites the server copy to Partitioned the two coexist and the upstream sees
// two values under one name (stale logouts, wrong account). Every rewritten
// Set-Cookie is therefore preceded by an expiry of the unpartitioned copy with
// the same name and path. Emitted FIRST so browsers without CHIPS (which
// ignore Partitioned and share one jar) delete then set, never set then delete.
function unpartitionedCookieDeletion(value) {
  const parts = String(value).split(";");
  const eq = parts[0].indexOf("=");
  const name = (eq === -1 ? parts[0] : parts[0].slice(0, eq)).trim();
  let path = "/";
  for (let i = 1; i < parts.length; i += 1) {
    const attr = parts[i].trim();
    if (attr.toLowerCase().startsWith("path=")) {
      path = attr.slice(5).trim();
    }
  }
  return name + "=; Path=" + path + "; Max-Age=0; Secure; SameSite=None";
}

const injectedScript = "(" + function (evaOrigin) {
  const flag = "__evaPreviewNavigationSync";
  if (window[flag]) return;
  window[flag] = true;

  let parentOrigin = "*";
  try {
    if (document.referrer) {
      parentOrigin = new URL(document.referrer).origin;
    }
  } catch {}

  let lastHref = "";

  function sendLocation() {
    const href = window.location.href;
    if (href === lastHref) return;
    lastHref = href;
    window.parent.postMessage({ type: ${JSON.stringify(PREVIEW_FRAME_MESSAGE.navigation)}, url: href }, parentOrigin);
  }

  function scheduleLocationSend() {
    window.requestAnimationFrame(sendLocation);
  }

  const originalPushState = window.history.pushState;
  window.history.pushState = function pushState() {
    const result = originalPushState.apply(window.history, arguments);
    scheduleLocationSend();
    return result;
  };

  const originalReplaceState = window.history.replaceState;
  window.history.replaceState = function replaceState() {
    const result = originalReplaceState.apply(window.history, arguments);
    scheduleLocationSend();
    return result;
  };

  window.addEventListener("popstate", scheduleLocationSend);
  window.addEventListener("hashchange", scheduleLocationSend);
  window.addEventListener("pageshow", scheduleLocationSend);
  window.addEventListener("load", scheduleLocationSend);
  // Cross-document navigation starting: Eva spins its reload button until the
  // iframe's next load, like a browser tab. beforeunload fires at the start
  // (an SSR route compiling server-side is the slow part); pagehide is late.
  window.addEventListener("beforeunload", function () {
    window.parent.postMessage({ type: ${JSON.stringify(PREVIEW_FRAME_MESSAGE.unload)} }, parentOrigin);
  });
  document.addEventListener("click", function () {
    window.setTimeout(sendLocation, 0);
  }, true);

  window.addEventListener("message", function (event) {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === ${JSON.stringify(PREVIEW_FRAME_MESSAGE.reload)}) {
      if (event.source !== window.parent || event.origin !== evaOrigin || !event.ports[0]) return;
      event.ports[0].postMessage("reloading");
      window.location.reload();
      return;
    }
    if (data.type === ${JSON.stringify(PREVIEW_FRAME_MESSAGE.historyBack)}) {
      window.history.back();
    }
    if (data.type === ${JSON.stringify(PREVIEW_FRAME_MESSAGE.historyForward)}) {
      window.history.forward();
    }
  });

  sendLocation();
  window.addEventListener("load", function () {
    performance.measure("eva-preview-navigation-to-load", { start: 0, end: performance.now() });
  }, { once: true });
  if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("paint")) {
    const observer = new PerformanceObserver(function (list) {
      const paint = list.getEntries().find(function (entry) { return entry.name === "first-contentful-paint"; });
      if (!paint) return;
      observer.disconnect();
      performance.measure("eva-preview-navigation-to-paint", { start: 0, end: paint.startTime });
      if (window.parent !== window && evaOrigin) {
        const timings = performance.getEntriesByType("navigation")[0]?.serverTiming ?? [];
        window.parent.postMessage({
          proxyMs: timings.find(t => t.name === "eva-proxy")?.duration,
          upstreamMs: timings.find(t => t.name === "eva-upstream")?.duration,
          type: ${JSON.stringify(PREVIEW_FRAME_MESSAGE.paint)},
          timeOrigin: performance.timeOrigin,
          paintMs: paint.startTime,
        }, evaOrigin);
      }
    });
    observer.observe({ type: "paint", buffered: true });
  }
}.toString() + ")(" + JSON.stringify(annotationParentOrigin()) + ");";

// The local Convex backend mints absolute URLs from its own loopback origin:
// storage.generateUploadUrl() returns http://127.0.0.1:3210/api/storage/...,
// and storage.getUrl() the same host - unreachable from the user's browser.
// Apps only point their Convex *client* at /__convex, so backend-minted URLs
// reach page code verbatim; this patch rewrites loopback Convex targets in
// fetch/XHR/WebSocket onto the proxied prefixes of the page's own origin.
const convexRewriteScript = "(" + function () {
  const flag = "__evaConvexLoopbackRewrite";
  if (window[flag]) return;
  window[flag] = true;

  function isLoopbackHost(hostname) {
    return (
      hostname === "127.0.0.1" ||
      hostname === "localhost" ||
      hostname === "[::1]"
    );
  }

  // In-sandbox browsers (agent-browser, curl-driven checks) reach loopback
  // directly; only pages served from a real preview origin need the rewrite.
  if (isLoopbackHost(window.location.hostname)) return;

  const PREFIX_BY_PORT = { 3210: "/__convex", 3211: "/__convex-site" };

  function rewriteLoopbackConvexUrl(value) {
    try {
      const url = new URL(String(value), window.location.href);
      if (!isLoopbackHost(url.hostname)) return null;
      const prefix = PREFIX_BY_PORT[url.port];
      if (!prefix) return null;
      const base =
        url.protocol === "ws:" || url.protocol === "wss:"
          ? window.location.origin.replace(/^http/, "ws")
          : window.location.origin;
      return base + prefix + url.pathname + url.search;
    } catch {
      return null;
    }
  }

  const originalFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      if (typeof input === "string" || input instanceof URL) {
        const rewritten = rewriteLoopbackConvexUrl(input);
        if (rewritten !== null) return originalFetch.call(this, rewritten, init);
      } else if (input instanceof Request) {
        const rewritten = rewriteLoopbackConvexUrl(input.url);
        if (rewritten !== null) {
          return originalFetch.call(this, new Request(rewritten, input), init);
        }
      }
    } catch {}
    return originalFetch.apply(this, arguments);
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function () {
    try {
      const rewritten = rewriteLoopbackConvexUrl(arguments[1]);
      if (rewritten !== null) arguments[1] = rewritten;
    } catch {}
    return originalOpen.apply(this, arguments);
  };

  const NativeWebSocket = window.WebSocket;
  function PatchedWebSocket(url, protocols) {
    const rewritten = rewriteLoopbackConvexUrl(url);
    const target = rewritten !== null ? rewritten : url;
    return protocols === undefined
      ? new NativeWebSocket(target)
      : new NativeWebSocket(target, protocols);
  }
  PatchedWebSocket.prototype = NativeWebSocket.prototype;
  PatchedWebSocket.CONNECTING = NativeWebSocket.CONNECTING;
  PatchedWebSocket.OPEN = NativeWebSocket.OPEN;
  PatchedWebSocket.CLOSING = NativeWebSocket.CLOSING;
  PatchedWebSocket.CLOSED = NativeWebSocket.CLOSED;
  window.WebSocket = PatchedWebSocket;

  // storage.getUrl() URLs land in the DOM (<img src>, <a href> download
  // links) without going through fetch, so rewrite those attributes too.
  function rewriteElementAttribute(element, name) {
    if (!element.getAttribute) return;
    const value = element.getAttribute(name);
    if (!value || value.indexOf("http") !== 0) return;
    const rewritten = rewriteLoopbackConvexUrl(value);
    if (rewritten !== null && rewritten !== value) {
      element.setAttribute(name, rewritten);
    }
  }

  function rewriteTree(root) {
    if (root.getAttribute) {
      rewriteElementAttribute(root, "src");
      rewriteElementAttribute(root, "href");
    }
    if (!root.querySelectorAll) return;
    const nodes = root.querySelectorAll("[src], [href]");
    for (let i = 0; i < nodes.length; i += 1) {
      rewriteElementAttribute(nodes[i], "src");
      rewriteElementAttribute(nodes[i], "href");
    }
  }

  const observer = new MutationObserver(function (mutations) {
    for (const mutation of mutations) {
      if (mutation.type === "attributes") {
        rewriteElementAttribute(mutation.target, mutation.attributeName);
      } else {
        for (const node of mutation.addedNodes) {
          rewriteTree(node);
        }
      }
    }
  });
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["src", "href"],
  });
  rewriteTree(document);
}.toString() + ")();";

// Cookies the app writes client-side never pass through responseHeaders, so
// without this patch they keep the browser's unpartitioned default while the
// proxy's rewrite makes the server copies Partitioned - two same-name cookies
// in the Cookie header (see unpartitionedCookieDeletion). document.cookie
// therefore applies the very same attribute rules, deletion first so
// non-CHIPS browsers (one jar) end up with the rewritten cookie, not none.
function installPartitionedDocumentCookie(rewrite, deletion) {
  const flag = "__evaPartitionedDocumentCookie";
  if (window[flag]) return;
  window[flag] = true;
  // Mirrors the proxy's loopback exemption: in-sandbox browsers are not
  // behind the cookie rewrite, so their client-side cookies must stay as-is.
  const host = window.location.hostname;
  if (host === "127.0.0.1" || host === "localhost" || host === "[::1]") return;
  const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  if (!descriptor || typeof descriptor.set !== "function" || typeof descriptor.get !== "function") return;
  Object.defineProperty(Document.prototype, "cookie", {
    configurable: true,
    enumerable: descriptor.enumerable,
    get: descriptor.get,
    set: function (value) {
      const text = String(value);
      descriptor.set.call(this, deletion(text));
      descriptor.set.call(this, rewrite(text));
    },
  });
}

const cookiePatchScript =
  "(" + installPartitionedDocumentCookie.toString() + ")(" +
  rewriteSetCookie.toString() + ", " + unpartitionedCookieDeletion.toString() + ");";

const annotationUrl = annotationPath + "?v=" + SCRIPT_VERSION;
const annotationBootstrap = ${JSON.stringify(PREVIEW_ANNOTATION_BOOTSTRAP)}.replace("__EVA_ANNOTATIONS_URL__", annotationUrl);
const ANNOTATION_SCRIPT = ${JSON.stringify(PREVIEW_ANNOTATION_SCRIPT)};

// The annotation script answers Eva over postMessage with page text, console
// output and failing request URLs, so it must know Eva's exact origin. It cannot
// derive it: we send "referrer-policy: no-referrer", leaving document.referrer
// empty on authenticated loads and set to the preview's own origin after any
// in-app navigation. Hand the origin over explicitly instead; empty string when
// no Eva URL is configured (ungated legacy proxy), which keeps the old
// referrer-only behaviour.
function annotationParentOrigin() {
  try {
    return WEB_APP_URL ? new URL(WEB_APP_URL).origin : "";
  } catch {
    return "";
  }
}

const PARENT_ORIGIN_SCRIPT =
  "window.__evaPreviewParentOrigin=" +
  JSON.stringify(annotationParentOrigin()) +
  ";";

// On-screen ping (idle pause): while the page is visible, POST to the proxy at
// most once per heartbeat interval, and only when there was input since the
// last ping. Each ping therefore reports real input no older than one interval,
// so the idle-pause grace is the only timer between the last input and the
// pause. (The ping used to continue for 10 minutes after the last input, which
// put that window in front of the grace.) A hidden tab, or a visible one nobody
// touches, sends nothing. Loopback pages are the agent's own browser.
const visibilityPingScript = "(" + function () {
  const flag = "__evaPreviewVisibilityPing";
  if (window[flag]) return;
  window[flag] = true;
  const host = window.location.hostname;
  if (host === "127.0.0.1" || host === "localhost" || host === "[::1]") return;

  let lastSentAt = 0;
  // Page load counts as input: someone just opened or navigated the page.
  let inputSinceLastPing = true;
  function ping() {
    if (!inputSinceLastPing) return;
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    if (now - lastSentAt < ${ACTIVITY_HEARTBEAT_INTERVAL_MS}) return;
    lastSentAt = now;
    inputSinceLastPing = false;
    fetch("/__eva_preview_proxy/active", {
      method: "POST",
      credentials: "include",
      keepalive: true,
    }).catch(function () {});
  }
  // Sends at once after a quiet interval; otherwise the interval tick sends it.
  function onInput() {
    inputSinceLastPing = true;
    ping();
  }
  ${JSON.stringify(SANDBOX_ENGAGEMENT_INPUT_EVENTS)}.forEach(function (type) {
    window.addEventListener(type, onInput, { capture: true, passive: true });
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") onInput();
  });
  window.setInterval(ping, ${ACTIVITY_HEARTBEAT_INTERVAL_MS});
  ping();
}.toString() + ")();";

// The version query busts the day-long cache when a new proxy ships the script.
const ACTIVITY_SCRIPT_TAG =
  '<script async data-eva-preview-activity src="' +
  activityScriptPath +
  "?v=" +
  SCRIPT_VERSION +
  '"></scr' +
  "ipt>";

// Splices by index, never String.replace: a string replacement expands "$&"
// and friends. The annotation script's CSS escape holds "$&", so replace once
// wrote a literal </head> inside it; the ping tag then landed there and its
// </script> cut the annotation script, leaking its source onto the page.
function insertBeforeHeadOrBodyClose(html, tag) {
  for (const close of ["</head>", "</body>"]) {
    const at = html.indexOf(close);
    if (at !== -1) return html.slice(0, at) + tag + html.slice(at);
  }
  return tag + html;
}

function injectVisibilityPing(html) {
  if (html.includes("data-eva-preview-activity")) return html;
  return insertBeforeHeadOrBodyClose(html, ACTIVITY_SCRIPT_TAG);
}

function buildInjectionTag() {
  const combined =
    cookiePatchScript +
    "\n" +
    convexRewriteScript +
    "\n" +
    injectedScript +
    "\n" +
    PARENT_ORIGIN_SCRIPT + "\n" + annotationBootstrap;
  const safeScript = combined.replace(/<\/script/gi, "<\\/script");
  return "<script data-eva-preview-nav-sync>" + safeScript + "</scr" + "ipt>";
}

// Each static script is compressed at most once per encoding.
const scriptVariants = new Map();
function servePreviewScript(req, res, script) {
  const headers = {
    "content-type": "application/javascript; charset=utf-8",
    "cache-control": script === COMMENTS_UI_SCRIPT
      ? "private, no-cache"
      : script === HTML2CANVAS_SCRIPT
        ? "private, max-age=86400" : "private, max-age=86400, immutable",
    "vary": "Accept-Encoding",
  };
  if (script === COMMENTS_UI_SCRIPT) {
    headers["etag"] = COMMENTS_UI_ETAG;
    if (req.headers["if-none-match"] === COMMENTS_UI_ETAG) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
  }
  const accepted = String(req.headers["accept-encoding"] || "").toLowerCase()
    .split(",").map(value => value.trim());
  const encoding = accepted.includes("br") ? "br" : accepted.includes("gzip") ? "gzip" : "";
  let body = script;
  if (encoding) {
    headers["content-encoding"] = encoding;
    const key = (script === ANNOTATION_SCRIPT ? "tools-" : script === HTML2CANVAS_SCRIPT ? "canvas-" : script === COMMENTS_UI_SCRIPT ? "comments-" : "ping-") + encoding;
    if (!scriptVariants.has(key)) {
      scriptVariants.set(key, encoding === "br"
        ? brotliCompressSync(script, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
        : gzipSync(script, { level: 9 }));
    }
    body = scriptVariants.get(key);
  }
  res.writeHead(200, headers);
  res.end(body);
}

const injectionTag = buildInjectionTag();

function injectHtml(html) {
  if (html.includes("data-eva-preview-nav-sync")) return html;

  return insertBeforeHeadOrBodyClose(html, injectionTag);
}

// noVNC's vnc_lite.html uses <script type="module" crossorigin="anonymous">.
// That forces credentialsless CORS on every relative import. Even with ACAO:*
// some browsers still fail the module graph behind Vercel's edge ("Failed to
// fetch dynamically imported module"). Dropping crossorigin makes the loads
// ordinary same-origin module fetches (cookies included).
function stripModuleCrossorigin(html) {
  return html.replace(
    /(<script\b[^>]*\btype\s*=\s*["']module["'][^>]*)\s+crossorigin(?:\s*=\s*["'][^"']*["'])?/gi,
    "$1",
  );
}

// Vercel Sandbox edge serves identical noVNC bytes that fail ES-module
// instantiation for larger files (inflate.js / rfb.js), while the same files
// load fine from a public CDN. Point the RFB import at jsDelivr; the WebSocket
// still targets this origin via host/path query params.
const NOVNC_CDN_RFB =
  "https://cdn.jsdelivr.net/npm/@novnc/novnc@1.7.0/core/rfb.js";

function rewriteNovncModuleImports(html) {
  return html
    .replace(
      /import\s+RFB\s+from\s+['"]\.\/core\/rfb\.js['"]/g,
      "import RFB from " + JSON.stringify(NOVNC_CDN_RFB),
    )
    .replace(
      /from\s+['"]\.\/core\/rfb\.js['"]/g,
      "from " + JSON.stringify(NOVNC_CDN_RFB),
    );
}

// Root-absolute URLs in a tab app's HTML ("/_next/x.js") would resolve against
// the preview origin and hit the dev server, so first-party attributes are
// moved under the tab's own prefix. Prefixes the proxy owns are left alone, as
// are protocol-relative ("//cdn/x") and absolute URLs.
const TAB_SKIP_PREFIX_RE =
  /^\/(?:__tab\/|__convex|__eva_preview_proxy)/;

function prefixTabPath(value, tabPrefix) {
  if (value.length === 0 || value[0] !== "/" || value[1] === "/") return null;
  if (TAB_SKIP_PREFIX_RE.test(value)) return null;
  return tabPrefix + value;
}

function rewriteTabHtml(html, tabPrefix) {
  const withAttributes = html.replace(
    /(\b(?:href|src|action)\s*=\s*["'])([^"']*)/gi,
    function rewriteAttribute(match, lead, value) {
      const prefixed = prefixTabPath(value, tabPrefix);
      return prefixed === null ? match : lead + prefixed;
    },
  );
  return withAttributes.replace(
    /(\bsrcset\s*=\s*["'])([^"']*)/gi,
    function rewriteSrcset(match, lead, value) {
      const entries = value.split(",").map(function rewriteEntry(entry) {
        const parts = /^(\s*)(\S*)([\s\S]*)$/.exec(entry);
        if (parts === null) return entry;
        const prefixed = prefixTabPath(parts[2], tabPrefix);
        return prefixed === null ? entry : parts[1] + prefixed + parts[3];
      });
      return lead + entries.join(",");
    },
  );
}

function rewriteHtml(html, injects, tabPrefix, pings) {
  let out = stripModuleCrossorigin(html);
  out = rewriteNovncModuleImports(out);
  if (tabPrefix) {
    out = rewriteTabHtml(out, tabPrefix);
  }
  if (injects) {
    out = injectHtml(out);
  }
  if (pings) {
    out = injectVisibilityPing(out);
  }
  return out;
}

// Vercel exposes each sandbox port on its OWN "*.vercel.run" subdomain. The proxy has no way to learn
// its own external hostname (Vercel's edge terminates TLS before this
// process), so it cannot rewrite a redirect to "the current host, new path" -
// it can only strip the host entirely and rely on the browser resolving a
// path-only Location against whatever origin it is already on. That is
// exactly what we want: any absolute "*.vercel.run" Location (e.g. the app
// building an absolute URL from a Host header that resolved to the unproxied
// dev-server port) would otherwise send the browser to a DIFFERENT port's
// subdomain than the one it loaded the page from, which Vercel's edge then
// rejects as "port is not exposed" for that host/path combination.
const VERCEL_HOST_SUFFIX = ".vercel.run";

function rewriteLocationHeader(value, route) {
  try {
    const parsed = new URL(value, "http://127.0.0.1:" + String(route.port));
    const isLocalUpstream =
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
      Number(parsed.port || "80") === route.port;
    const isVercelHost = parsed.hostname.endsWith(VERCEL_HOST_SUFFIX);
    if (isLocalUpstream || isVercelHost) {
      const path = parsed.pathname + parsed.search + parsed.hash;
      // A tab upstream redirects within its own app ("/login"), which must stay
      // under the tab prefix or it would land on the dev server.
      if (
        route.tabPrefix &&
        parsed.pathname !== route.tabPrefix &&
        !parsed.pathname.startsWith(route.tabPrefix + "/")
      ) {
        return route.tabPrefix + path;
      }
      return path;
    }
    return value;
  } catch {
    return value;
  }
}

function responseHeaders(
  upstreamHeaders,
  injectsHtml,
  addCors,
  rewriteCookies,
  route,
) {
  const headers = {};
  for (const name of Object.keys(upstreamHeaders)) {
    const lower = name.toLowerCase();
    if (lower === "content-security-policy") continue;
    if (lower === "x-frame-options") continue;
    if (injectsHtml && lower === "content-length") continue;

    const value = upstreamHeaders[name];
    if (value === undefined) continue;

    if (lower === "location") {
      if (Array.isArray(value)) {
        headers[name] = value.map(function rewriteOne(item) {
          return rewriteLocationHeader(String(item), route);
        });
      } else {
        headers[name] = rewriteLocationHeader(String(value), route);
      }
      continue;
    }

    if (lower === "set-cookie" && rewriteCookies) {
      const cookies = Array.isArray(value) ? value : [String(value)];
      const out = [];
      for (const cookie of cookies) {
        const key = String(cookie).split("=", 1)[0].trim();
        if (key === SESSION_COOKIE || key === COMMENTS_COOKIE) continue;
        out.push(unpartitionedCookieDeletion(String(cookie)));
        out.push(rewriteSetCookie(String(cookie)));
      }
      if (out.length) headers[name] = out;
      continue;
    }

    headers[name] = value;
  }

  if (injectsHtml) {
    headers["cache-control"] = "no-store";
  }

  // noVNC loads RFB as <script type="module" crossorigin="anonymous">, which
  // requires ACAO even for same-origin module graphs. Without it the browser
  // rejects the module and the page never leaves "Loading".
  if (addCors) {
    headers["access-control-allow-origin"] = "*";
  }

  return headers;
}

function appCookies(value) {
  return String(value).split(";").filter(function keep(part) {
    const name = part.split("=", 1)[0].trim();
    return name !== SESSION_COOKIE && name !== COMMENTS_COOKIE;
  }).join(";").trim();
}

function requestHeaders(clientHeaders, routePort) {
  const headers = {};
  for (const name of Object.keys(clientHeaders)) {
    const lower = name.toLowerCase();
    if (lower === "host") continue;
    if (lower === "accept-encoding") continue;

    if (lower === "cookie") {
      const cookies = appCookies(clientHeaders[name]);
      if (cookies) headers[name] = cookies;
      continue;
    }
    const value = clientHeaders[name];
    if (value === undefined) continue;
    headers[name] = value;
  }
  headers.host = "127.0.0.1:" + String(routePort);
  const asset = /^(script|style|font|image|worker|sharedworker)$/.test(clientHeaders["sec-fetch-dest"]);
  headers["accept-encoding"] = asset && clientHeaders["accept-encoding"] || "identity";
  return headers;
}

function compressPreviewAsset(req, upstream, headers) {
  if (req.method !== "GET" || upstream.statusCode !== 200 ||
      headers["content-encoding"] || headers["content-range"] || headers["content-digest"] ||
      headers["content-md5"] || headers.digest || headers.vary === "*" ||
      upstream.headers["set-cookie"] || req.headers.authorization || req.headers.range ||
      /\b(?:no-transform|no-store)\b/i.test(headers["cache-control"] || "") ||
      !/^(script|style|worker|sharedworker)$/.test(req.headers["sec-fetch-dest"]) ||
      !/^(?:text\/(?:javascript|css)|application\/javascript)(?:;|$)/i.test(headers["content-type"] || "") ||
      !(Number(headers["content-length"]) >= 4096)) return false;
  const vary = String(headers.vary || "");
  if (!/(?:^|,)\s*accept-encoding\s*(?:,|$)/i.test(vary)) {
    headers.vary = vary ? vary + ", Accept-Encoding" : "Accept-Encoding";
  }
  let br = 0, gzip = 0;
  for (const token of String(req.headers["accept-encoding"] || "").toLowerCase().split(",")) {
    const match = /^\s*(br|gzip)\s*(?:;\s*q\s*=\s*(0(?:\.\d*)?|1(?:\.0*)?))?\s*$/.exec(token);
    if (!match) continue;
    const quality = Number(match[2] ?? 1);
    if (match[1] === "br") br = quality;
    else gzip = quality;
  }
  if (!br && !gzip) return false;
  delete headers["content-length"];
  delete headers["accept-ranges"];
  if (headers.etag && headers.etag.startsWith('"')) headers.etag = "W/" + headers.etag;
  headers["content-encoding"] = br >= gzip ? "br" : "gzip";
  return true;
}

// Cache the compressed bytes, never the response or access decision. Hash the
// actual body so even unversioned Vite modules reflect same-size edits immediately.
function createAssetSender() {
  const options = { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } };
  const encode = promisify(brotliCompress);
  const cache = new Map();
  const pending = new Map();
  const limit = 8 * 1024 * 1024;
  let cachedBytes = 0;
  let buffering = 0;

  async function compressed(body) {
    const key = crypto.createHash("sha256").update(body).digest("hex");
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit);
      return hit;
    }
    if (pending.has(key)) return pending.get(key);
    const job = encode(body, options);
    pending.set(key, job);
    try {
      const result = await job;
      cache.set(key, result);
      cachedBytes += result.length;
      while (cachedBytes > limit || cache.size > 256) {
        const oldest = cache.keys().next().value;
        cachedBytes -= cache.get(oldest).length;
        cache.delete(oldest);
      }
      return result;
    } finally {
      pending.delete(key);
    }
  }

  return async function send(req, upstream, res, encoding) {
    const size = Number(upstream.headers["content-length"]);
    const policy = upstream.headers["cache-control"] || "";
    const cacheable = encoding === "br" && size <= 1024 * 1024 && buffering + size <= limit &&
      !/\bprivate\b/i.test(policy) && (!appCookies(req.headers.cookie || "") || /\bpublic\b/i.test(policy));
    const fail = (err) => { if (err && !res.destroyed) res.destroy(err); };
    if (!cacheable) {
      const stream = encoding === "br" ? createBrotliCompress(options) : createGzip({ level: 1 });
      pipeline(upstream, stream, res, fail);
      return;
    }
    buffering += size;
    try {
      const chunks = [];
      for await (const chunk of upstream) chunks.push(chunk);
      if (res.destroyed) return;
      const body = Buffer.concat(chunks);
      if (body.length !== size) throw new Error("Incomplete preview asset");
      const result = await compressed(body);
      if (!res.destroyed) res.end(result);
    } catch (err) {
      fail(err);
    } finally {
      buffering -= size;
    }
  };
}
const sendAsset = createAssetSender();

// Only hint fixed, versioned runtime filenames from this proxy's primary app.
// Drop the previous set when Vite re-optimizes its dependencies.
const viteHints = new Map();
function rememberViteRuntime(req, upstream, path) {
  const match = /^\/node_modules\/\.vite\/deps\/(react|react-dom_client|react_jsx-dev-runtime|react_jsx-runtime)\.js\?v=([a-f0-9]{8})$/.exec(path);
  if (!match) return;
  const h = upstream.headers;
  if (upstream.statusCode !== 200) {
    if (viteHints.has(path)) viteHints.delete(path);
    return;
  }
  if (req.method !== "GET" || req.headers["sec-fetch-dest"] !== "script" ||
      req.headers.authorization || req.headers.range || h["set-cookie"] ||
      !/^(?:text|application)\/javascript(?:;|$)/i.test(h["content-type"] || "") ||
      !/\bimmutable\b/i.test(h["cache-control"] || "") ||
      /\b(?:private|no-store|no-cache)\b/i.test(h["cache-control"])) return;
  for (const previous of viteHints.keys()) {
    if (!previous.endsWith("?v=" + match[2])) viteHints.delete(previous);
  }
  viteHints.set(path, Date.now() + 120000);
}

function cachePreviewAsset(req, upstream, headers, path) {
  if (req.method !== "GET" || upstream.statusCode !== 200 ||
      headers["cache-control"] || headers.expires || headers.pragma ||
      upstream.headers["set-cookie"] || headers.vary === "*" ||
      req.headers.authorization || req.headers.range) return;
  if (!/^(script|style|font|image|worker|sharedworker)$/.test(req.headers["sec-fetch-dest"])) return;
  const type = String(headers["content-type"] || "");
  if (!/^(?:text\/(?:javascript|css)|application\/(?:javascript|font-woff)|font\/|image\/)/i.test(type)) return;
  const fingerprinted = /^\/(?:assets|_next\/static)\/[^?]*[.-][a-f0-9]{12,64}\.(?:m?js|css|woff2?|png|webp|svg|avif|jpe?g)$/i.test(path);
  const optimized = /^\/node_modules\/\.vite\/deps\/[^?]+\.js\?v=[a-f0-9]{8,64}$/i.test(path);
  if (fingerprinted || optimized) {
    headers["cache-control"] = "private, max-age=3600, immutable";
  } else if (headers.etag || headers["last-modified"]) {
    headers["cache-control"] = "private, no-cache";
  }
}

function checkWarmPreview(header, res) {
  const parts = /^(\d{13}-[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(header);
  if (!parts || Math.abs(Date.now() - Number(parts[1].slice(0, 13))) > 30000) return false;
  const nonce = parts[1];
  const mac = crypto.createHmac("sha256", sessionKey).update("probe:" + nonce).digest();
  if (!crypto.timingSafeEqual(mac, Buffer.from(parts[2], "hex"))) return false;
  const socket = net.createConnection({ host: "127.0.0.1", port: targetPort });
  const finish = (ready) => {
    if (res.writableEnded) return;
    socket.destroy();
    res.writeHead(ready ? 200 : 503, { "cache-control": "no-store" });
    res.end(ready ? crypto.createHmac("sha256", sessionKey)
      .update("ready:" + nonce + ":" + targetPort + ":" + SCRIPT_VERSION).digest("hex") : "");
  };
  socket.setTimeout(250, () => finish(false));
  socket.once("error", () => finish(false));
  socket.once("connect", () => finish(true));
  return true;
}

const server = http.createServer(function handleRequest(clientReq, clientRes) {
  const requestStart = performance.now();
  const path = clientReq.url || "/";
  if (path === healthPath) {
    if (checkWarmPreview(clientReq.headers["x-eva-probe"], clientRes)) return;
    clientRes.writeHead(200, { "content-type": "text/plain" });
    clientRes.end("target=" + String(targetPort) + ";" + SCRIPT_VERSION);
    return;
  }
  if (path.split("?")[0] === html2canvasPath) {
    if (!authorize(clientReq, clientRes)) return;
    servePreviewScript(clientReq, clientRes, HTML2CANVAS_SCRIPT);
    return;
  }

  if (!authorize(clientReq, clientRes)) return;
  if (path.split("?")[0] === annotationPath) {
    servePreviewScript(clientReq, clientRes, ANNOTATION_SCRIPT);
    return;
  }
  if (path.split("?")[0] === commentsUiPath) {
    loadCommentsUi().then(
      (script) => servePreviewScript(clientReq, clientRes, script),
      (err) => {
        console.error("Eva preview proxy:", err);
        clientRes.writeHead(502, { "cache-control": "no-store" });
        clientRes.end();
      },
    );
    return;
  }
  if (path.split("?")[0] === commentsPath) {
    // The page cannot read the HttpOnly cookie, so the proxy hands it over.
    const stored = parseCookies(clientReq.headers["cookie"])[COMMENTS_COOKIE];
    if (!stored) {
      clientRes.writeHead(404, { "cache-control": "no-store" });
      clientRes.end();
      return;
    }
    clientRes.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    clientRes.end(b64urlToBuf(stored).toString("utf8"));
    return;
  }
  if (path.split("?")[0] === activityScriptPath) {
    servePreviewScript(clientReq, clientRes, visibilityPingScript);
    return;
  }
  if (path.split("?")[0] === activityPingPath) {
    if (!isLoopbackRequest(clientReq)) {
      noteExternalActivity(requestSubject(clientReq));
    }
    clientRes.writeHead(204, { "cache-control": "no-store" });
    clientRes.end();
    return;
  }
  if (countsAsActivity(clientReq)) {
    noteExternalActivity(requestSubject(clientReq));
  }

  // Strip a (consumed/stale) grant param before forwarding so it never leaks
  // to the dev server's own request logs.
  let routePath = path;
  if (routePath.indexOf(GRANT_PARAM) !== -1) {
    try {
      const u = new URL(routePath, "https://127.0.0.1");
      u.searchParams.delete(GRANT_PARAM);
      routePath = u.pathname + u.search + u.hash;
    } catch {}
  }

  const route = resolveRouteWithReferer(routePath, clientReq.headers);

  const upstreamStart = performance.now();
  const upstreamReq = http.request(
    {
      hostname: "127.0.0.1",
      port: route.port,
      path: route.path,
      method: clientReq.method,
      headers: requestHeaders(clientReq.headers, route.port),
    },
    function handleUpstream(upstreamRes) {
      const contentType = String(upstreamRes.headers["content-type"] || "");
      const contentEncoding = String(
        upstreamRes.headers["content-encoding"] || "",
      );
      const isHtml =
        contentType.toLowerCase().includes("text/html") && !contentEncoding;
      const injectsHtml = route.injects && isHtml;
      const pingsHtml =
        ACTIVITY_ENABLED && isHtml && isDocumentRequest(clientReq);
      // Always rewrite HTML so noVNC module scripts lose crossorigin=.
      const rewriteHtmlBody = isHtml;
      let pathname = route.path;
      try {
        pathname = new URL(route.path, "https://127.0.0.1").pathname;
      } catch {}
      const addCors = AUTH_PORT === 6080 && STATIC_ASSET_RE.test(pathname);

      // Loopback clients (in-sandbox agent browser, curl, Inngest) talk plain
      // http to localhost - leave their cookies untouched.
      const outgoing = responseHeaders(
        upstreamRes.headers,
        rewriteHtmlBody,
        addCors,
        !isLoopbackRequest(clientReq),
        route,
      );
      if (injectsHtml) {
        const timing = "eva-proxy;dur=" + (upstreamStart - requestStart).toFixed(2) +
          ", eva-upstream;dur=" + (performance.now() - upstreamStart).toFixed(2);
        outgoing["server-timing"] = [outgoing["server-timing"], timing].filter(Boolean).join(", ");
        const links = ["<" + annotationUrl + ">; rel=modulepreload; fetchpriority=low"];
        if (!route.tabPrefix && upstreamRes.statusCode === 200) {
          for (const [asset, expires] of viteHints) {
            if (expires > Date.now()) links.push("<" + asset + ">; rel=modulepreload");
            else viteHints.delete(asset);
          }
        }
        outgoing.link = outgoing.link ? [].concat(outgoing.link, links) : links;
      }
      let compress = false;
      if (!rewriteHtmlBody && route.injects && !route.tabPrefix) {
        rememberViteRuntime(clientReq, upstreamRes, route.path);
        cachePreviewAsset(clientReq, upstreamRes, outgoing, route.path);
        compress = compressPreviewAsset(clientReq, upstreamRes, outgoing);
      }
      clientRes.writeHead(upstreamRes.statusCode || 502, outgoing);
      if (injectsHtml) clientRes.flushHeaders();

      if (compress) {
        void sendAsset(clientReq, upstreamRes, clientRes, outgoing["content-encoding"]);
        return;
      }
      if (!rewriteHtmlBody) {
        upstreamRes.pipe(clientRes);
        return;
      }

      // noVNC / code-server HTML must be rewritten as a whole document
      // (vnc_lite.html imports RFB at the END of <body>, so the module
      // rewrites cannot stop at </head>). Those pages are tiny static files,
      // so buffering them is free. Tab routes buffer for the same reason: the
      // root-relative attribute rewrite spans the whole document.
      if (BUFFER_WHOLE_HTML || route.tabPrefix) {
        const chunks = [];
        upstreamRes.on("data", function handleData(chunk) {
          chunks.push(chunk);
        });
        upstreamRes.on("end", function handleEnd() {
          const html = Buffer.concat(chunks).toString("utf8");
          clientRes.end(
            rewriteHtml(html, injectsHtml, route.tabPrefix, pingsHtml),
          );
        });
        return;
      }

      // Dev-server HTML streams. Buffering the full document here destroyed
      // upstream streaming (Next.js flushes a static shell in ~0.5s, then
      // streams the rest): TTFB became equal to total render time. Instead,
      // buffer only until </head>, inject the script there, then pass every
      // later byte straight through as it arrives.
      const HEAD_CLOSE = "</head>";
      const pending = [];
      let overlap = Buffer.alloc(0);
      let injected = false;

      function writeWithBackpressure(chunk) {
        if (!clientRes.write(chunk)) {
          upstreamRes.pause();
          clientRes.once("drain", function handleDrain() {
            upstreamRes.resume();
          });
        }
      }

      upstreamRes.on("data", function handleData(chunk) {
        if (injected) {
          writeWithBackpressure(chunk);
          return;
        }
        const keep = HEAD_CLOSE.length - 1;
        const boundary = Buffer.concat([overlap, chunk.subarray(0, keep)]);
        const split = boundary.indexOf(HEAD_CLOSE);
        const idx = split < 0 ? chunk.indexOf(HEAD_CLOSE) : split - overlap.length;
        if (split < 0 && idx < 0) {
          pending.push(chunk);
          overlap = (chunk.length >= keep ? chunk : boundary).subarray(-keep);
          return;
        }
        injected = true;
        const headEnd = idx + HEAD_CLOSE.length;
        pending.push(chunk.subarray(0, headEnd));
        const prefix = pending.length === 1 ? pending[0] : Buffer.concat(pending);
        pending.length = 0;
        overlap = Buffer.alloc(0);
        const head = rewriteHtml(prefix.toString("utf8"), injectsHtml, null, pingsHtml);
        const rest = chunk.subarray(headEnd);
        if (!rest.length) {
          writeWithBackpressure(head);
          return;
        }
        clientRes.write(head);
        writeWithBackpressure(rest);
      });
      upstreamRes.on("end", function handleEnd() {
        if (injected) {
          clientRes.end();
          return;
        }
        // No </head> in the document: fall back to the whole-document rewrite
        // (injectHtml handles </body> and prepend). Everything is already
        // buffered in "pending", so nothing was lost by waiting.
        clientRes.end(
          rewriteHtml(Buffer.concat(pending).toString("utf8"), injectsHtml, null, pingsHtml),
        );
      });
    },
  );

  upstreamReq.on("error", function handleProxyError(error) {
    if (!clientRes.headersSent) {
      clientRes.writeHead(502, { "content-type": "text/plain" });
    }
    clientRes.end("Preview proxy upstream error: " + error.message);
  });

  clientReq.pipe(upstreamReq);
});

server.on("upgrade", function handleUpgrade(req, socket, head) {
  // WebSockets cannot follow the HTML grant->cookie 302. In cross-site iframes
  // (Eva web app -> *.vercel.run) the Partitioned session cookie is also often
  // missing on the upgrade request, which left noVNC stuck on "Loading".
  // Accept either a valid session cookie OR a grant on the upgrade URL
  // (DesktopPanel forwards __eva_grant via noVNC's path query param).
  if (!isLoopbackRequest(req)) {
    const cookies = parseCookies(req.headers["cookie"]);
    const session = cookies[SESSION_COOKIE];
    req.evaSession = session ? verifySession(session) : null;
    let authorized = Boolean(req.evaSession);
    if (!authorized) {
      try {
        const parsed = new URL(
          req.url || "/",
          "https://" + (req.headers["host"] || "127.0.0.1"),
        );
        const grant = parsed.searchParams.get(GRANT_PARAM);
        if (grant && verifyGrant(grant)) {
          authorized = true;
        }
      } catch {}
    }
    if (!authorized) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
  }
  if (countsAsActivity(req)) noteExternalActivity(requestSubject(req));
  // Strip grant from the upstream path so websockify sees a clean /websockify.
  let upgradeUrl = req.url || "/";
  if (upgradeUrl.indexOf(GRANT_PARAM) !== -1) {
    try {
      const u = new URL(upgradeUrl, "https://127.0.0.1");
      u.searchParams.delete(GRANT_PARAM);
      upgradeUrl = u.pathname + u.search + u.hash;
    } catch {}
  }
  const route = resolveRouteWithReferer(upgradeUrl, req.headers);
  const upstream = net.connect(route.port, "127.0.0.1", function handleConnect() {
    const lines = [
      (req.method || "GET") + " " + route.path + " HTTP/" + req.httpVersion,
    ];

    for (const name of Object.keys(req.headers)) {
      const value = req.headers[name];
      if (value === undefined) continue;
      if (name.toLowerCase() === "cookie") {
        const cookies = appCookies(value);
        if (cookies) lines.push("cookie: " + cookies);
        continue;
      }
      if (name.toLowerCase() === "host") {
        lines.push("host: 127.0.0.1:" + String(route.port));
        continue;
      }
      if (Array.isArray(value)) {
        for (const item of value) {
          lines.push(name + ": " + item);
        }
      } else {
        lines.push(name + ": " + String(value));
      }
    }

    upstream.write(lines.join("\r\n") + "\r\n\r\n");
    if (head.length > 0) {
      upstream.write(head);
    }

    upstream.pipe(socket);
    socket.pipe(upstream);
  });

  upstream.on("error", function handleUpgradeError() {
    socket.destroy();
  });
});

server.listen(proxyPort, "0.0.0.0", function handleListen() {
  console.log(
    "Eva preview proxy listening on " +
      String(proxyPort) +
      " -> 127.0.0.1:" +
      String(targetPort),
  );
});
`.trim();
}

/** Verify a cached app origin without sending a user grant to it. */
export async function verifyWarmPreview(origin: string, targetPort: number, secret: string): Promise<boolean> {
  if (!/^https:\/\/[a-z0-9-]+\.vercel\.run$/.test(origin)) return false;
  const nonce = Date.now() + "-" + randomBytes(16).toString("hex");
  const mac = (message: string) => createHmac("sha256", Buffer.from(secret, "hex")).update(message).digest("hex");
  try {
    const response = await fetch(new URL(HEALTH_PATH, origin), {
      headers: { "x-eva-probe": nonce + "." + mac("probe:" + nonce) },
      redirect: "error",
      signal: AbortSignal.timeout(600),
    });
    return response.ok && (await response.text()) === mac("ready:" + nonce + ":" + targetPort + ":" + SCRIPT_VERSION);
  } catch {
    return false;
  }
}

async function publicProxyHealth(
  sandbox: SandboxHandle,
  proxyPort: number,
): Promise<string | null> {
  try {
    const { url } = await sandbox.previewUrl(proxyPort);
    const res = await fetch(new URL(HEALTH_PATH, url), {
      signal: AbortSignal.timeout(2_000),
    });
    return res.ok ? (await res.text()).trim() : null;
  } catch {
    return null;
  }
}

async function proxyAlreadyRunning(
  sandbox: SandboxHandle,
  targetPort: number,
  proxyPort: number,
  justResumed = false,
): Promise<boolean> {
  const expected = `target=${targetPort};${SCRIPT_VERSION}`;
  if (
    !justResumed &&
    (await publicProxyHealth(sandbox, proxyPort)) === expected
  )
    return true;
  try {
    const health = await execHandle(
      sandbox,
      `curl -fsS --max-time 2 http://127.0.0.1:${proxyPort}${HEALTH_PATH} || { [ "$?" = 7 ] && echo offline; }`,
      5,
      "/tmp",
    );
    return health.trim() === expected;
  } catch {
    return (
      justResumed && (await publicProxyHealth(sandbox, proxyPort)) === expected
    );
  }
}

async function launchProxy(
  sandbox: SandboxHandle,
  targetPort: number,
  proxyPort: number,
  authParams: PreviewProxyAuthParams,
): Promise<void> {
  const scriptPath = `/tmp/eva-preview-proxy-${targetPort}.mjs`;
  const pidPath = `/tmp/eva-preview-proxy-${targetPort}.pid`;
  const logPath = `/tmp/eva-preview-proxy-${targetPort}.log`;
  const script = buildPreviewProxyScript(authParams);
  await writeSandboxFile(sandbox, scriptPath + ".gz", gzipSync(script, { level: 3 }));
  const command = [
    `gzip -dc '${scriptPath}.gz' > '${scriptPath}.new' && mv '${scriptPath}.new' '${scriptPath}' && rm -f '${scriptPath}.gz' || exit 1`,
    `if [ -f '${pidPath}' ] && kill -0 "$(cat '${pidPath}')" 2>/dev/null; then kill "$(cat '${pidPath}')" 2>/dev/null || true; sleep 0.2; fi`,
    `if command -v fuser >/dev/null 2>&1; then fuser -k ${proxyPort}/tcp >/dev/null 2>&1 || true; fi`,
    `if command -v lsof >/dev/null 2>&1; then for p in $(lsof -ti :${proxyPort} 2>/dev/null || true); do kill "$p" 2>/dev/null || true; done; fi`,
  ].join("\n");

  await execHandle(sandbox, command, 15, "/tmp");
  await sandbox.execDetached(
    `EVA_PREVIEW_TARGET_PORT=${targetPort} EVA_PREVIEW_PROXY_PORT=${proxyPort} node '${scriptPath}' > '${logPath}' 2>&1`,
    {
      env: {
        EVA_PROXY_SESSION_SECRET: authParams.sessionSecret,
        EVA_PROXY_ACTIVITY_HMAC: authParams.activityHmac ?? "",
      },
    },
  );
  await execHandle(
    sandbox,
    `i=0; while [ "$i" -lt 24 ]; do if [ "$(curl -fsS --max-time 1 'http://127.0.0.1:${proxyPort}${HEALTH_PATH}' 2>/dev/null)" = "target=${targetPort};${SCRIPT_VERSION}" ]; then exit 0; fi; i=$((i+1)); if [ "$i" -le 5 ]; then sleep 0.05; else sleep 0.25; fi; done; tail -n 80 '${logPath}' 2>/dev/null || true; exit 1`,
    15,
    "/tmp",
  );
}

/**
 * Starts a small in-sandbox reverse proxy for the dev server. The proxy injects
 * a route-sync script into HTML so the cross-origin iframe can report SPA and
 * full-page navigations to Eva via postMessage.
 */
export async function ensurePreviewNavigationProxy(
  sandbox: SandboxHandle,
  targetPort: number,
  authParams: PreviewProxyAuthParams,
  fixedProxyPort?: number,
  justResumed = false,
): Promise<number> {
  if (!isPort(targetPort)) {
    throw new Error(`Invalid preview target port: ${targetPort}`);
  }

  const { port: proxyPort, running } = await resolvePreviewProxyPort(
    sandbox,
    targetPort,
    fixedProxyPort,
    justResumed,
  );
  if (running) {
    return proxyPort;
  }

  await launchProxy(sandbox, targetPort, proxyPort, authParams);
  return proxyPort;
}
