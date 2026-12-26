"use node";

import type { SandboxHandle } from "../_sandbox/provider";
import { ensureEvaEnvInteractiveHookScript } from "../_sandbox/evaEnvFile";
import {
  PACKAGE_HELPER_SCRIPT,
  pkgInstall,
} from "../_sandbox_runtime/packageManager";
import { tmuxSessionName } from "./consoleSessionName";
import { errorMessage } from "@vvedantb/server";

export async function ensureSharedTerminal(
  handle: SandboxHandle,
  ptyInstanceId: string | undefined,
): Promise<{ sessionName: string; isNewPty: boolean; initialOutput: string }> {
  const sessionName = tmuxSessionName(ptyInstanceId);
  await handle.exec(
    `${PACKAGE_HELPER_SCRIPT}\ncommand -v tmux >/dev/null 2>&1 || ${pkgInstall("tmux")}`,
    { cwd: "/", timeoutSeconds: 120 },
  );
  try {
    await handle.exec(ensureEvaEnvInteractiveHookScript(), {
      cwd: "/",
      timeoutSeconds: 15,
    });
  } catch (error) {
    console.warn(
      `[sandbox] ensureEvaEnvInteractiveHook failed on ${handle.id}: ${errorMessage(error)}`,
    );
  }
  const existing = await handle.exec(
    `tmux has-session -t ${sessionName} >/dev/null 2>&1 && echo existing || echo missing`,
    { cwd: "/", timeoutSeconds: 5 },
  );
  const sessionExists = existing.output.trim() === "existing";
  return {
    sessionName,
    isNewPty: !sessionExists,
    initialOutput: sessionExists
      ? (
          await handle.exec(
            `tmux capture-pane -pt ${sessionName} -S -2000 2>/dev/null || true`,
            { cwd: "/", timeoutSeconds: 10 },
          )
        ).output
      : "",
  };
}
