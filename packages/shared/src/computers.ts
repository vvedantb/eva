import type { Id } from "@eva/backend";
import dayjs from "./utils/dayjs";
import { COMPUTER_OFFLINE_MS, type ComputerInstallStep } from "./computerProtocol";
import { sandboxProviderLabel, type SandboxProviderKind } from "./sandboxProvider";

export interface ComputerFacts {
  name: string;
  lastSeenAt?: number;
  system?: { platform: string; vcpus: number; memoryGb: number };
  setup?:
    | { kind: "installing"; step: ComputerInstallStep; at: number }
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

const SLOWEST_INSTALL_STEP_MS = 20 * 60_000;

const INSTALL_STEP_LABELS: Record<ComputerInstallStep, string> = {
  linux: "Setting up Linux",
  restart: "Waiting for Windows to restart",
  docker: "Installing Docker",
  connect: "Connecting",
};

/** What a computer can do now. Only a `ready` one can take a new chat. */
export function computerStatus(
  computer: ComputerFacts,
  now: number,
): ComputerStatus {
  const { lastSeenAt, setup } = computer;
  if (setup?.kind === "installing") {
    if (setup.step !== "restart" && now - setup.at > SLOWEST_INSTALL_STEP_MS) {
      return { kind: "failed", label: "Set-up stopped. Run the command again." };
    }
    return { kind: "preparing", label: INSTALL_STEP_LABELS[setup.step] };
  }
  if (lastSeenAt === undefined) {
    return setup?.kind === "failed"
      ? { kind: "failed", label: `Set-up failed: ${setup.error}` }
      : { kind: "unlinked", label: "Not connected yet" };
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
  remove: (name: string) =>
    `Eva deletes its chats and their files from ${name}. Work that is not pushed is lost. Your own folders stay.`,
} as const;

/** The computers that the set-up knows, and how a person starts it on each. */
export const SETUP_SYSTEMS = [
  {
    value: "windows",
    label: "Windows",
    steps: "On that computer, open PowerShell, paste this command and press Enter.",
  },
  {
    value: "unix",
    label: "Mac or Linux",
    steps: "On that computer, open a terminal, paste this command and press Enter.",
  },
] as const;
export type SetupSystem = (typeof SETUP_SYSTEMS)[number]["value"];

/** The computer picker's entry for no computer. */
export const CLOUD_LABEL = "Cloud";

/** The machine behind a chat. `computer` is null when its owner removed it from Eva. */
export type Machine =
  | { kind: "cloud"; provider: SandboxProviderKind }
  | { kind: "computer"; computer: ComputerFacts | null };

export function machineLabel(machine: Machine, now: number): string {
  if (machine.kind === "cloud") {
    return `${CLOUD_LABEL} · ${sandboxProviderLabel(machine.provider)}`;
  }
  const { computer } = machine;
  return computer
    ? `${computer.name} · ${computerStatus(computer, now).label}`
    : "Removed computer";
}

/** Where a new chat runs. `folder` null means a fresh clone on that computer. */
export type RunPlace =
  | { kind: "cloud" }
  | { kind: "computer"; computerId: Id<"computers">; folder: string | null };

export const IN_CLOUD: RunPlace = { kind: "cloud" };

/** The picked place, or the cloud when the person removed that computer. */
export function livePlace(
  place: RunPlace,
  computers: ReadonlyArray<{ _id: Id<"computers"> }> | undefined,
): RunPlace {
  if (place.kind === "cloud" || computers === undefined) return place;
  return computers.some(({ _id }) => _id === place.computerId) ? place : IN_CLOUD;
}

export function runPlaceArgs(place: RunPlace): {
  computerId?: Id<"computers">;
  ownFolder?: string;
} {
  if (place.kind === "cloud") return {};
  return {
    computerId: place.computerId,
    ...(place.folder === null ? {} : { ownFolder: place.folder }),
  };
}

export const FOLDER_COPY = {
  freshCopy: "Fresh copy",
  ownFolder: "My folder",
  pathLabel: "Path of the folder",
  pathPlaceholder: "/Users/you/code/app",
  invalid: "Write the full path, for example /Users/you/code/app or C:\\code\\app",
  writePath: "Write its path above",
  note: "the agent works on your own files and branch. It commits or pushes only when you ask.",
} as const;

/** The full path in its one stored form, or null when it is not a full path. */
export function parseFolderPath(text: string): string | null {
  const path = text.trim().replace(/^(['"])(.*)\1$/, "$2").replace(/[\\/]+$/, "");
  const isFull = /^\/[^/]/.test(path) || /^[a-z]:[\\/][^\\/]/i.test(path);
  const climbs = path.split(/[\\/]/).includes("..");
  return isFull && !climbs && path.length <= 1_000 ? path : null;
}

export function folderName(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? path;
}

/** The folders that chats of this repository used on the computer, newest first. */
export function foldersFor(
  computer: { folders?: ReadonlyArray<{ repo: string; path: string }> },
  repo: { owner: string; name: string },
): string[] {
  const key = folderRepoKey(repo);
  return (computer.folders ?? []).flatMap((folder) => (folder.repo === key ? [folder.path] : []));
}

export function folderRepoKey({ owner, name }: { owner: string; name: string }): string {
  return `${owner}/${name}`.toLowerCase();
}
