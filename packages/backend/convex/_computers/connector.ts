import type { Doc } from "../_generated/dataModel";
import { COMPUTER_RUNNER_VERSION } from "./runnerVersion.generated";

/** The version of the program that connects a computer, and what its update does. */
export function connectorOf({ connectorVersion: version, refusedVersion }: Doc<"computers">) {
  if (version === undefined) return undefined;
  if (version === COMPUTER_RUNNER_VERSION) return { version, update: "none" as const };
  const update = refusedVersion === COMPUTER_RUNNER_VERSION ? ("failed" as const) : ("waiting" as const);
  return { version, update };
}

/** Until its update, a computer has the image of the version before. */
export function awaitsUpdate(computer: Doc<"computers">): boolean {
  return connectorOf(computer)?.update === "waiting";
}
