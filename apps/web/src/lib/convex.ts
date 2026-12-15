import { ConvexHttpClient } from "convex/browser";
import { ConvexReactClient } from "convex/react";
import { clientEnv } from "@/env/client";
import { convexDeploymentUrl } from "./convexDeploymentUrl";

if (!clientEnv.VITE_CONVEX_URL) {
  throw new Error("Missing VITE_CONVEX_URL in your .env file");
}

const deploymentUrl = convexDeploymentUrl(
  clientEnv.VITE_CONVEX_URL,
  window.location.origin,
);

export const convex = new ConvexReactClient(deploymentUrl);

/** A one-off HTTP client for reads that cannot wait for `convex` to sign in. */
export function convexHttpClient(token: string): ConvexHttpClient {
  const client = new ConvexHttpClient(deploymentUrl);
  client.setAuth(token);
  return client;
}
