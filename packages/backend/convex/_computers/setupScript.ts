import { RUNNER_PATH, SETUP_PATH_PREFIX, connectorName } from "./runnerPath";
import { SETUP_SCRIPTS } from "./setupScripts.generated";

export interface SetupTarget {
  cloudUrl: string;
  siteUrl: string;
  token: string;
}

const LOAD_NEWEST_RUNNER = [
  `const r=await fetch(process.env.EVA_SITE+'${RUNNER_PATH}');`,
  "if(r.ok===false)throw new Error('Eva answered '+r.status);",
  "const f='/tmp/eva-runner.mjs';",
  "(await import('node:fs')).writeFileSync(f,await r.text());",
  "await import(f)",
].join("");

function runArgs({ cloudUrl, siteUrl, token }: SetupTarget): string {
  return [
    `-d --name ${connectorName(siteUrl)} --restart unless-stopped`,
    "-v /var/run/docker.sock:/var/run/docker.sock",
    `-e EVA_URL=${cloudUrl} -e EVA_SITE=${siteUrl} -e EVA_TOKEN=${token}`,
    `node:24-slim node --input-type=module -e "${LOAD_NEWEST_RUNNER}"`,
  ].join(" ");
}

/** The named script for one computer, or null when there is no such script. */
export function setupScript(name: string, target: SetupTarget): string | null {
  const script = Object.entries(SETUP_SCRIPTS).find(([key]) => key === name)?.[1];
  if (script === undefined) return null;
  return script
    .replaceAll("__RUN_ARGS__", () => runArgs(target))
    .replaceAll("__CONNECTOR__", connectorName(target.siteUrl))
    .replaceAll("__SITE__", target.siteUrl)
    .replaceAll("__TOKEN__", target.token);
}

const COMPUTER_IS_GONE_EXIT_CODE = 42;

/**
 * For a computer that the person removed, or a token that never existed. The
 * script that also does the clean-up on Windows stays the same.
 */
export function expiredSetupScript(name: string): string {
  if (name === "keep-running") return SETUP_SCRIPTS["keep-running"];
  const message = "This command has expired. In Eva, select Add computer again.";
  if (name === "windows") return `Write-Host '${message}'`;
  return `echo '${message}'; exit ${COMPUTER_IS_GONE_EXIT_CODE}`;
}

/**
 * One line that a person pastes in a terminal. It starts Windows PowerShell
 * itself, so it works in PowerShell and in the Command Prompt.
 */
export function setupCommands({ siteUrl, token }: Omit<SetupTarget, "cloudUrl">): {
  windows: string;
  unix: string;
} {
  const from = `${siteUrl}${SETUP_PATH_PREFIX}`;
  return {
    windows: `powershell -c "irm ${from}windows -Headers @{Authorization='Bearer ${token}'} | iex"`,
    unix: `curl -fsSL ${from}unix -H 'Authorization: Bearer ${token}' | sh`,
  };
}
