import type { Id } from "@eva/backend";
import dayjs from "./utils/dayjs";
import { COMPUTER_OFFLINE_MS, type ComputerInstallStep } from "./computerProtocol";
import { sandboxProviderLabel, type SandboxProviderKind } from "./sandboxProvider";

export { uninstallCommand } from "./computerUninstall";

/** How often a view checks again whether a computer is still online. */
export const COMPUTER_CLOCK_MS = 15_000;

/** The same for the settings page, which counts the seconds. */
export const COMPUTER_SECONDS_CLOCK_MS = 5_000;

export interface ComputerFacts {
  name: string;
  lastSeenAt?: number;
  system?: { platform: string; vcpus: number; memoryGb: number };
  setup?:
    | { kind: "installing"; step: ComputerInstallStep; at: number }
    | { kind: "preparing" }
    | { kind: "ready" }
    | { kind: "failed"; error: string };
  usage?: { cpuPercent: number; memoryUsedGb: number; diskUsedGb?: number };
  awakeChats?: number;
  newChats?: number;
  connector?: { version: string; update: "none" | "waiting" | "failed" };
  repos?: Array<{
    label: string;
    state: "ready" | "preparing" | "waiting" | "failed";
    problem?: string;
  }>;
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
  if (!isOnline(computer, now)) {
    return { kind: "offline", label: `Offline, last seen ${dayjs(lastSeenAt).fromNow()}` };
  }
  if (setup?.kind === "failed") {
    return { kind: "failed", label: `Set-up failed: ${setup.error}` };
  }
  if (setup?.kind === "ready") return { kind: "ready", label: "Online" };
  return { kind: "preparing", label: "Getting ready" };
}

export const COMPUTER_DOT_TONE = {
  unlinked: "cancelled",
  offline: "cancelled",
  preparing: "progress",
  failed: "critical",
  ready: "active",
} as const satisfies Record<ComputerStatus["kind"], string>;

function isOnline({ lastSeenAt = 0 }: ComputerFacts, now: number): boolean {
  return now - lastSeenAt <= COMPUTER_OFFLINE_MS;
}

const CHAT_GB = 2;
const BUILD_GB = 3;

function memoryTakenGb({ usage, awakeChats = 0, newChats = 0 }: ComputerFacts): number {
  return Math.max((usage?.memoryUsedGb ?? 0) + newChats * CHAT_GB, awakeChats * CHAT_GB);
}

function isFull(computer: ComputerFacts): boolean {
  const { system, awakeChats = 0 } = computer;
  if (!system || awakeChats === 0) return false;
  return system.memoryGb - memoryTakenGb(computer) < CHAT_GB + BUILD_GB;
}

function loadOf(computer: ComputerFacts): number {
  const { system, usage } = computer;
  return Math.max(
    system ? memoryTakenGb(computer) / system.memoryGb : 0,
    (usage?.cpuPercent ?? 0) / 100,
  );
}

/**
 * Whether a computer can take a new chat. It is full when a new chat would leave
 * too little memory for one build. Quiet chats count, because each can start to
 * work again. A computer without chats takes its first one at any size.
 */
export function computerRoom(
  computer: ComputerFacts,
  now: number,
): { kind: "open" | "full" | "unavailable"; label: string } {
  const { kind, label } = computerStatus(computer, now);
  if (kind !== "ready") return { kind: "unavailable", label };
  if (!isFull(computer)) return { kind: "open", label };
  return { kind: "full", label: `Full · ${sandboxesRunningLabel(computer.awakeChats ?? 0)}` };
}

/** The computer that gets the next chat, so that all of them share the work. */
export function leastLoaded<Computer extends ComputerFacts>(
  computers: ReadonlyArray<Computer>,
  now: number,
): Computer | null {
  const [first] = computers
    .filter((computer) => computerRoom(computer, now).kind === "open")
    .sort((a, b) => loadOf(a) - loadOf(b));
  return first ?? null;
}

const REPO_STATE_LABELS = {
  ready: "",
  preparing: "preparing",
  waiting: "starts when no agent works",
  failed: "failed",
};

function preparedReposLabel(repos: NonNullable<ComputerFacts["repos"]>): string {
  return repos
    .map(({ label, state, problem }) => {
      const text = state === "waiting" && problem ? "tries again" : REPO_STATE_LABELS[state];
      const detail = [text, problem].filter(Boolean).join(": ");
      return detail ? `${label} (${detail})` : label;
    })
    .join(", ");
}

/** The live numbers of a computer that is online. An older connector sends no usage. */
export function computerStats(
  computer: ComputerFacts,
  now: number,
): Array<{ label: string; value: string }> {
  if (!isOnline(computer, now)) return [];
  const { lastSeenAt = now, usage, system, repos = [] } = computer;
  const seconds = Math.max(0, Math.round((now - lastSeenAt) / 1000));
  return [
    ...(usage && system
      ? [
          { label: "CPU", value: `${usage.cpuPercent}%` },
          { label: "RAM", value: `${usage.memoryUsedGb} of ${system.memoryGb} GB` },
        ]
      : []),
    ...(usage?.diskUsedGb === undefined
      ? []
      : [{ label: "Docker disk", value: `${usage.diskUsedGb} GB` }]),
    { label: "Last seen", value: seconds < 5 ? "just now" : `${seconds}s ago` },
    ...(repos.length === 0 ? [] : [{ label: "Prepared repos", value: preparedReposLabel(repos) }]),
  ];
}

const CONNECTOR_UPDATE_LABELS = {
  none: "up to date",
  waiting: "update waiting",
  failed: "update failed",
};

export function computerSystemLabel(computer: ComputerFacts, now: number): string | undefined {
  const { system, usage, connector } = computer;
  if (!system) return undefined;
  return [
    system.platform,
    `${system.vcpus} CPUs`,
    ...(usage && isOnline(computer, now) ? [] : [`${system.memoryGb} GB`]),
    ...(connector
      ? [
          `eva-runner ${connector.version.slice(0, 7)} (${CONNECTOR_UPDATE_LABELS[connector.update]})`,
        ]
      : []),
  ].join(" · ");
}

export function sandboxesRunningLabel(count: number): string {
  return `${count} ${count === 1 ? "sandbox" : "sandboxes"} running`;
}

export const COMPUTER_COPY = {
  add: "Add computer",
  empty: "No computers yet",
  remove: (name: string) =>
    `Eva deletes its chats and their files from ${name}. Work that is not pushed is lost. Your own folders stay.`,
  uninstall: (name: string) =>
    `If ${name} cannot reach Eva, run this on it too. It removes every Eva from that computer.`,
  makeDefault: "Make default",
  clearDefault: "Stop using as default",
  startOnAny: "Start new chats on any of my computers",
} as const;

/** The computers that the set-up knows, and how a person starts it on each. */
export const SETUP_SYSTEMS = [
  {
    value: "windows",
    label: "Windows",
    steps:
      "On that computer, open PowerShell, paste this command and press Enter. Windows may need to restart once. The set-up asks you before it does.",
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

/** The entry that lets Eva choose the computer. */
export const ANY_COMPUTER_LABEL = "Any of my computers";

/** What a person can pick: one computer, any of theirs, or null for the cloud. */
export type ComputerChoice = Id<"computers"> | "any" | null;

/** What the entry for any computer says beside its name. */
export function anyComputerRoom(
  computers: ReadonlyArray<ComputerFacts>,
  now: number,
): { open: boolean; label: string } {
  if (leastLoaded(computers, now)) return { open: true, label: "" };
  const online = computers.some((computer) => computerRoom(computer, now).kind === "full");
  return { open: false, label: online ? "Full" : "None online" };
}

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
  | { kind: "anyComputer" }
  | { kind: "computer"; computerId: Id<"computers">; folder: string | null };

export const IN_CLOUD: RunPlace = { kind: "cloud" };

export function placeOfChoice(choice: ComputerChoice): RunPlace {
  if (choice === null) return IN_CLOUD;
  if (choice === "any") return { kind: "anyComputer" };
  return { kind: "computer", computerId: choice, folder: null };
}

export function choiceOfPlace(place: RunPlace): ComputerChoice {
  if (place.kind === "cloud") return null;
  return place.kind === "anyComputer" ? "any" : place.computerId;
}

/**
 * The picked place, or the cloud while no computer can take the chat. Before the
 * person picks (null), it is their default, and null while that still loads. A picked computer that is offline
 * stays: the chat waits for it. So does a picked folder, which is only there.
 */
export function livePlace(
  picked: RunPlace | null,
  computers: ReadonlyArray<ComputerFacts & { _id: Id<"computers"> }> | undefined,
  defaultChoice: ComputerChoice | undefined,
  now: number,
): RunPlace | null {
  if (computers === undefined) return picked;
  if (picked === null && defaultChoice === undefined) return null;
  const place = picked ?? placeOfChoice(defaultChoice ?? null);
  if (place.kind === "cloud") return place;
  if (place.kind === "anyComputer") return leastLoaded(computers, now) ? place : IN_CLOUD;
  const computer = computers.find(({ _id }) => _id === place.computerId);
  if (!computer) return IN_CLOUD;
  const { kind } = computerRoom(computer, now);
  const stays = kind === "open" || place.folder !== null || (picked !== null && kind !== "full");
  return stays ? place : IN_CLOUD;
}

export function runPlaceArgs(place: RunPlace): {
  computerId?: Id<"computers"> | "any";
  ownFolder?: string;
} {
  return {
    computerId: choiceOfPlace(place) ?? undefined,
    ...(place.kind === "computer" && place.folder !== null ? { ownFolder: place.folder } : {}),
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
