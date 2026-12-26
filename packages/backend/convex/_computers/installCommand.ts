"use node";

import { RUNNER_PATH } from "./runnerPath";
import { requiredEnv } from "@vvedantb/server";
import {
  resolvePublicConvexCloudUrl,
  resolvePublicConvexSiteUrl,
} from "../_env/publicConvexUrls";

const LOAD_RUNNER = [
  `const r=await fetch(process.env.EVA_SITE+'${RUNNER_PATH}');`,
  "if(r.ok===false)throw new Error('Eva answered '+r.status);",
  "const f='/tmp/eva-runner.mjs';",
  "(await import('node:fs')).writeFileSync(f,await r.text());",
  "await import(f)",
].join("");

/**
 * One line for a terminal on macOS, Linux or Windows. It needs only Docker,
 * and has no character that one of their shells would expand. The runner loads
 * its own code at each start, so it stays up to date.
 */
export function buildInstallCommand(token: string): string {
  const cloudUrl =
    resolvePublicConvexCloudUrl(process.env) ?? requiredEnv("CONVEX_CLOUD_URL");
  const siteUrl =
    resolvePublicConvexSiteUrl(process.env, cloudUrl) ??
    requiredEnv("CONVEX_SITE_URL");
  return [
    "docker run -d --name eva --restart unless-stopped",
    "-v /var/run/docker.sock:/var/run/docker.sock",
    `-e EVA_URL=${cloudUrl} -e EVA_SITE=${siteUrl} -e EVA_TOKEN=${token}`,
    `node:24-slim node --input-type=module -e "${LOAD_RUNNER}"`,
  ].join(" ");
}
