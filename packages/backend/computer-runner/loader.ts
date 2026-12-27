import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { RUNNER_CODE_PATH, RUNNER_PATH } from "../convex/_computers/runnerPath";
import { chooseVersion, codeFile, countStart, isTrusted, writeWhole } from "./versions";

declare const RUNNER_VERSION: string;
declare const RUNNER_SHA256: string;

const TRIAL_MS = 3 * 60_000;

const site = process.env.EVA_SITE;

async function download(): Promise<void> {
  const response = await fetch(`${site}${RUNNER_CODE_PATH}`);
  if (!response.ok) throw new Error(`Eva answered ${response.status}`);
  const code = await response.text();
  if (createHash("sha256").update(code).digest("hex") !== RUNNER_SHA256) {
    throw new Error("The download of the runner is damaged, or Eva has just changed it.");
  }
  writeWhole(codeFile(RUNNER_VERSION), code);
}

const reachesEva = () => fetch(`${site}${RUNNER_PATH}`).then(({ ok }) => ok, () => false);

async function endFailedTrial(version: string): Promise<void> {
  let wasOffline: boolean;
  do {
    await setTimeout(TRIAL_MS);
    wasOffline = !(await reachesEva());
  } while (!isTrusted(version) && wasOffline);
  if (isTrusted(version)) return;
  console.error(`Version ${version} did not reach Eva and Docker in time.`);
  process.exit(1);
}

const version = chooseVersion(RUNNER_VERSION);
if (!isTrusted(version)) {
  await download();
  countStart(version);
  void endFailedTrial(version);
} else if (!existsSync(codeFile(version))) {
  await download();
}
await import(pathToFileURL(codeFile(version)).href);
