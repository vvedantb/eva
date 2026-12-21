"use node";

import type { SandboxHandle } from "../_sandbox/provider";
import {
  EVA_CONFIG_PATH,
  findEvaApp,
  parseEvaConfig,
} from "../_evaConfig/config";
import { execHandle } from "./helpers";

export const STARTUP_MARKER_PATH = "/tmp/.startup-commands-done";

const NO_MARKER = "__eva_no_startup_marker__";

export async function readStartupMarker(
  sandbox: SandboxHandle,
): Promise<string | null> {
  try {
    const out = await execHandle(
      sandbox,
      `cat ${STARTUP_MARKER_PATH} 2>/dev/null || printf %s ${NO_MARKER}`,
      5,
    );
    const content = out.trim();
    return content === NO_MARKER ? null : content;
  } catch {
    return null;
  }
}

export function startupMarkerMatches(
  marker: string | null,
  fingerprint: string,
): boolean {
  if (marker === null) return false;
  return marker === "" || marker === fingerprint;
}

export async function writeStartupMarker(
  sandbox: SandboxHandle,
  fingerprint: string,
): Promise<void> {
  await execHandle(
    sandbox,
    `printf %s ${fingerprint} > ${STARTUP_MARKER_PATH}`,
    5,
  );
}

export async function readBranchAppCommands(
  sandbox: SandboxHandle,
  rootDirectory: string | undefined,
): Promise<{ startup: string[]; sync: string[]; background: string[] } | null> {
  let text: string;
  try {
    text = await execHandle(
      sandbox,
      `cat ${EVA_CONFIG_PATH} 2>/dev/null || true`,
      5,
    );
  } catch {
    return null;
  }
  if (text.trim() === "") return null;
  const parsed = parseEvaConfig(text);
  if (!parsed.ok) {
    console.warn(`[sandbox] branch ${parsed.error} — using cached commands`);
    return null;
  }
  const app = findEvaApp(parsed.value, rootDirectory);
  if (!app) return null;
  return { startup: app.startup, sync: app.sync, background: app.background };
}
