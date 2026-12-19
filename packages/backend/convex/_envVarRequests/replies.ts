import { gatewayManaged } from "../_sandbox/credentialGateway";
import { EVA_ENV_FILE } from "../_sandbox/vercelEnvFile";

export function savedReply(
  key: string,
  scope: "repo" | "team",
  live: boolean,
  otherRepo?: string,
): string {
  if (gatewayManaged(key)) {
    const target = otherRepo ?? "this repo";
    return `I saved ${key} for ${target} at ${scope} scope. EVA keeps the value outside the sandbox. Start a fresh sandbox to use the updated configuration.`;
  }
  if (otherRepo !== undefined) {
    return `I saved ${key} in ${otherRepo}'s ${scope} env vars. Its sandboxes load it on their next start; this one does not get it.`;
  }
  const stored = `I saved ${key} in Eva's ${scope} env vars.`;
  return live
    ? `${stored} It is in ${EVA_ENV_FILE} now: new shells have it, and \`. ${EVA_ENV_FILE}\` loads it into an open one. Restart the dev server if it needs it.`
    : `${stored} The sandbox was not running, so it loads on the next start.`;
}

export function declinedReply(key: string): string {
  return `I declined to provide ${key}. Continue without it, or tell me what you need it for.`;
}
