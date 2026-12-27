"use node";

import { createHmac } from "node:crypto";
import { previewProxyPort } from "@eva/shared";
import { PREVIEW_COMMENTS_UI_ROUTE } from "@eva/shared/previewCommentsUi";
import { errorMessage } from "@vvedantb/server";
import type { Id } from "../_generated/dataModel";
import { getPreviewGrantPublicJwk } from "../_auth/previewCommentsToken";
import { resolvePublicConvexSiteUrl } from "../_env/publicConvexUrls";
import { tryGetEvaBaseUrl } from "../_env/webAppUrl";
import { previewSessionSecret } from "../previewGrant";
import type { SandboxHandle } from "../_sandbox/provider";
import { previewActivityHmacMessage } from "./callbackAuth";
import { buildPortListenProbeCommand } from "./httpReadyProbe";
import {
  launchProxy,
  VERCEL_PREVIEW_PROXY_PORT,
  type PreviewProxyAuthParams,
} from "./previewProxy";

interface GuardedSandbox {
  sandboxId: string;
  repoId: Id<"githubRepos">;
}

function previewActivityParams(sandboxId: string): {
  activityUrl: string;
  activityHmac: string;
} {
  const secret = process.env.ENCRYPTION_KEY;
  const siteUrl = resolvePublicConvexSiteUrl(process.env);
  if (!secret || !siteUrl) return { activityUrl: "", activityHmac: "" };
  return {
    activityUrl: `${siteUrl}/api/preview/activity`,
    activityHmac: createHmac("sha256", secret)
      .update(previewActivityHmacMessage(sandboxId))
      .digest("hex"),
  };
}

/** What the preview proxy on the public port needs to ask each visitor for an Eva login. */
export function previewGuardParams(
  { sandboxId, repoId }: GuardedSandbox,
  proxyPort: number,
  inject: boolean,
): PreviewProxyAuthParams {
  const webAppUrl = tryGetEvaBaseUrl();
  if (!webAppUrl) throw new Error("Preview authentication requires WEB_APP_URL");
  const siteUrl = resolvePublicConvexSiteUrl(process.env);
  return {
    publicKeyJwk: getPreviewGrantPublicJwk(),
    sandboxId,
    repoId,
    webAppUrl,
    inject,
    authPort: proxyPort,
    sessionSecret: previewSessionSecret(sandboxId, proxyPort),
    ...previewActivityParams(sandboxId),
    commentsUiUrl: siteUrl ? siteUrl + PREVIEW_COMMENTS_UI_ROUTE : undefined,
  };
}

/**
 * Starts the preview proxy before an app whose own port is the public one. The app
 * listens on another port, so without the proxy `localhost:3000` has no answer for an
 * agent until a person opens the preview. An app that ignores PORT would also take the
 * public port, where nobody then asks for a login. A program that has the port already
 * keeps it until a preview opens. The app starts without the proxy when this fails.
 */
export async function guardAppPort(
  handle: SandboxHandle,
  sandbox: GuardedSandbox,
  devPort: number,
  listenPort: number,
): Promise<void> {
  const proxyPort = previewProxyPort(devPort);
  if (devPort !== VERCEL_PREVIEW_PROXY_PORT || listenPort === proxyPort) return;
  try {
    const probe = await handle.exec(buildPortListenProbeCommand(proxyPort, "busy", "free"), {
      cwd: "/",
      timeoutSeconds: 10,
    });
    if (probe.output.trim() !== "free") return;
    const params = previewGuardParams(sandbox, proxyPort, true);
    await launchProxy(handle, listenPort, proxyPort, params);
  } catch (error) {
    console.warn(
      `[sandbox] preview proxy did not start before the app on ${sandbox.sandboxId}: ${errorMessage(error)}`,
    );
  }
}
