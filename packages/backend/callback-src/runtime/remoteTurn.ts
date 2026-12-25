import { sleep } from "./daemonProcess.js";

const ABORT_TIMEOUT_MS = 2_500;

let abortHeldTurn: (() => Promise<void>) | null = null;

/** Asks the server that runs this turn to stop it, and waits briefly for the answer. */
export async function abortRemoteTurn(): Promise<void> {
  const abort = abortHeldTurn;
  if (abort === null) return;
  abortHeldTurn = null;
  await Promise.race([abort().catch(() => undefined), sleep(ABORT_TIMEOUT_MS)]);
}

function abortThenExit(): void {
  void abortRemoteTurn().then(() => process.exit(143));
}

/**
 * Registers a turn that another process runs, such as `opencode serve`. That
 * process outlives this one, so an exit in the middle of the turn (a stop, a
 * kill or a lost lease) must also stop the turn there. Returns the release to
 * call when the turn ends by itself.
 */
export function holdRemoteTurn(abort: () => Promise<void>): () => void {
  abortHeldTurn = abort;
  process.once("SIGTERM", abortThenExit);
  return () => {
    abortHeldTurn = null;
    process.off("SIGTERM", abortThenExit);
  };
}
