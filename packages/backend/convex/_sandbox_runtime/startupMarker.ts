"use node";

import { redactSecrets } from "@eva/shared/redactSecrets";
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
  const out = await execHandle(
    sandbox,
    `cat ${STARTUP_MARKER_PATH} 2>/dev/null || printf %s ${NO_MARKER}`,
    5,
  );
  const content = out.trim();
  return content === NO_MARKER ? null : content;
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

export type BranchAppCommands =
  | { kind: "commands"; startup: string[]; sync: string[]; background: string[] }
  | { kind: "missing" }
  | { kind: "invalid"; error: string };

/**
 * The app's commands from the checked-out `.eva/config.json`. `missing`: no
 * file, or the app is not in it. `invalid`: the file does not parse.
 */
export async function readBranchAppCommands(
  sandbox: SandboxHandle,
  rootDirectory: string | undefined,
): Promise<BranchAppCommands> {
  const text = await execHandle(
    sandbox,
    `cat ${EVA_CONFIG_PATH} 2>/dev/null || true`,
    5,
  );
  if (text.trim() === "") return { kind: "missing" };
  const parsed = parseEvaConfig(text);
  if (!parsed.ok) {
    const error = redactSecrets(parsed.error);
    console.warn(`[sandbox] branch ${error}`);
    return { kind: "invalid", error };
  }
  const app = findEvaApp(parsed.value, rootDirectory);
  if (!app) return { kind: "missing" };
  return { kind: "commands", startup: app.startup, sync: app.sync, background: app.background };
}
