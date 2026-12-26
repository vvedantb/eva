import dayjs from "./utils/dayjs";
import { COMPUTER_OFFLINE_MS } from "./computerProtocol";

export interface ComputerFacts {
  name: string;
  lastSeenAt?: number;
  system?: { platform: string; vcpus: number; memoryGb: number };
  setup?:
    | { kind: "preparing" }
    | { kind: "ready" }
    | { kind: "failed"; error: string };
}

export type ComputerStatus =
  | { kind: "unlinked"; label: string }
  | { kind: "offline"; label: string }
  | { kind: "preparing"; label: string }
  | { kind: "failed"; label: string }
  | { kind: "ready"; label: string };

/** What a computer can do now. Only a `ready` one can take a new chat. */
export function computerStatus(
  computer: ComputerFacts,
  now: number,
): ComputerStatus {
  const { lastSeenAt, setup } = computer;
  if (lastSeenAt === undefined) {
    return { kind: "unlinked", label: "Not connected yet" };
  }
  if (now - lastSeenAt > COMPUTER_OFFLINE_MS) {
    return { kind: "offline", label: `Offline, last seen ${dayjs(lastSeenAt).fromNow()}` };
  }
  if (setup?.kind === "failed") {
    return { kind: "failed", label: `Set-up failed: ${setup.error}` };
  }
  if (setup?.kind === "ready") return { kind: "ready", label: "Online" };
  return { kind: "preparing", label: "Getting ready" };
}

export function computerSystemLabel(computer: ComputerFacts): string | undefined {
  if (!computer.system) return undefined;
  const { platform, vcpus, memoryGb } = computer.system;
  return `${platform} · ${vcpus} CPUs · ${memoryGb} GB`;
}

export const COMPUTER_COPY = {
  add: "Add computer",
  empty: "No computers yet",
  install: "Install Docker on the computer. Then run this command there. It is shown once.",
  remove: (name: string) =>
    `Eva loses access to ${name} at once. Chats on it can no longer run. Their files stay on the computer.`,
} as const;

/** The computer picker's entry for no computer. */
export const CLOUD_LABEL = "Cloud";
