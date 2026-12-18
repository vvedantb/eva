import { raceConnectedTab } from "./connectedTab";
import { preconnect } from "@/lib/utils/previewConnection";
import { useEffect, useRef, useState } from "react";
import { RedirectToSignIn, useAuth } from "@clerk/react";
import { ConvexHttpClient } from "convex/browser";
import { openSharedPreview, warmLastPreview } from "./sharedPreview";
import { watchWakeProgress, type WakeProgress } from "./wakeProgress";
import { z } from "zod";
import { api } from "@eva/backend";
import { clientEnv } from "@/env/client";
import { convexDeploymentUrl } from "@/lib/convexDeploymentUrl";

const searchSchema = z.object({
  sandbox: z.string().catch(""),
  repo: z.string().catch(""),
  port: z.coerce.number().int().min(1).max(65535).optional().catch(undefined),
  return: z.string().catch(""),
});

function returnPath(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return null;
  }
}

const deployment = convexDeploymentUrl(
  clientEnv.VITE_CONVEX_URL,
  window.location.origin,
);

preconnect(new URL(deployment).origin, true);
if (window.location.pathname.startsWith("/p/")) warmLastPreview();

let navigating = false;
function navigate(url: string, source: "connected" | "standalone") {
  if (navigating) return;
  navigating = true;
  performance.measure("eva-preview-handoff-" + source, { start: 0 });
  stopRace?.();
  window.location.replace(url);
}
const stopRace = raceConnectedTab(window.location, (url) => navigate(url, "connected"));

async function mintGrantUrl(convex: ConvexHttpClient): Promise<string> {
  const search = searchSchema.parse(
    Object.fromEntries(new URLSearchParams(window.location.search)),
  );
  const path = returnPath(search.return);
  if (path === null || !search.repo || !search.sandbox || !search.port) {
    throw new Error("This preview link is invalid.");
  }
  return await convex.action(api.previewGrant.mintPreviewGrant, {
    sandboxId: search.sandbox,
    repoId: search.repo,
    port: search.port,
    path,
  });
}

function progressTitle(progress: WakeProgress): string {
  if (progress.phase === "starting") return "Starting the sandbox";
  if (progress.phase === "devServer") return "Waiting for the dev server";
  return "Opening preview";
}

// Plain CSS: this entry loads no design system, so the page stays small.
const handoffCss = `
.ph{font:14px system-ui;position:fixed;inset:0;display:grid;place-items:center;padding:0 24px}
.ph-card{width:260px;max-width:100%}
.ph-head{display:flex;align-items:center;gap:10px;font-weight:500;margin:0}
.ph-spin{width:14px;height:14px;border:2px solid color-mix(in srgb,currentColor 20%,transparent);border-top-color:currentColor;border-radius:50%;animation:ph-spin .8s linear infinite;flex:none}
.ph-steps{list-style:none;margin:14px 0 0;padding:0 0 0 2px;display:grid;gap:9px}
.ph-step{display:flex;align-items:center;gap:10px;font-size:13px}
.ph-mark{width:14px;display:grid;place-items:center;flex:none;font-size:12px}
.ph-complete{opacity:.55}.ph-complete .ph-mark{color:#4ade80}
.ph-pending{opacity:.3}.ph-pending .ph-mark:before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor}
.ph-active .ph-mark:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;animation:ph-pulse 1s ease-in-out infinite}
.ph-error{text-align:center}
@keyframes ph-spin{to{transform:rotate(360deg)}}
@keyframes ph-pulse{50%{opacity:.25}}
`;

export function PreviewHandoff() {
  const isShared = window.location.pathname.startsWith("/p/");
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<WakeProgress>({ phase: "opening" });
  const ran = useRef(false);

  /* eslint-disable-next-line no-effect/no-event-handler -- Start the handoff once Clerk restores the signed-in session. */
  useEffect(() => {
    if (isLoaded && !isSignedIn) stopRace?.();
    if (!isLoaded || !isSignedIn || ran.current || navigating) return;
    ran.current = true;
    const location = new URL(window.location.href);
    const convex = new ConvexHttpClient(deployment);
    performance.mark("eva-preview-authenticated");
    const refresh = () => getToken({ template: "convex" });
    let stopProgress: (() => void) | undefined;
    refresh()
      .then((token) => {
        if (!token) throw new Error("Sign in to Eva to open this preview.");
        if (navigating) throw new Error("Preview already opened.");
        convex.setAuth(token);
        if (!isShared) return mintGrantUrl(convex);
        stopProgress = watchWakeProgress(convex, location, setProgress);
        return openSharedPreview(location, async (args) => {
          if (navigating || location.href !== window.location.href)
            throw new Error("Preview navigation cancelled.");
          if (args.poll) {
            const current = await refresh();
            if (!current)
              throw new Error("Sign in to Eva to open this preview.");
            convex.setAuth(current);
          }
          return convex.action(api.sandbox.openPreviewLink, args);
        });
      })
      .then((url) => {
        if (location.href !== window.location.href) return;
        performance.measure("eva-preview-handoff", "eva-preview-authenticated");
        navigate(url, "standalone");
      })
      .catch((err: Error) => {
        if (navigating) return;
        stopRace?.();
        setError(err.message || "You do not have access to this preview.");
      })
      .finally(() => stopProgress?.());
  }, [isLoaded, isSignedIn, getToken, isShared]);

  if (isLoaded && !isSignedIn) {
    return <RedirectToSignIn signInForceRedirectUrl={window.location.href} />;
  }
  if (!isShared && error === null) return null;
  return (
    <main className="ph">
      <style>{handoffCss}</style>
      {error ? (
        <div className="ph-error">
          <p role="status">{error}</p>
          {/* design-check-ignore-next-line — bare handoff page that loads no design system; Button would pull it into this entry */}
          <button onClick={() => window.location.reload()}>Retry</button>
        </div>
      ) : (
        <div className="ph-card">
          <p role="status" className="ph-head">
            <span className="ph-spin" aria-hidden />
            {progressTitle(progress)}
          </p>
          {progress.phase === "starting" && progress.steps.length > 0 && (
            <ol className="ph-steps">
              {progress.steps.map((step, index) => (
                <li key={index} className={`ph-step ph-${step.status}`}>
                  <span className="ph-mark" aria-hidden>
                    {step.status === "complete" ? "✓" : null}
                  </span>
                  {step.label.replace(/\.{3}$/, "")}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </main>
  );
}
