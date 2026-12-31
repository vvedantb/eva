import type { SandboxKind, SandboxProviderKind } from "./provider";

const PREFIXES: Record<Exclude<SandboxKind, "vercel">, string> = {
  agent37: "agent37_",
  boat: "boat_",
  computer: "computer_",
};

/**
 * Which provider owns a stored sandbox or snapshot id. Vercel ids are stored
 * bare, as they always were; every other provider's id carries its prefix. So
 * a sandbox stays on its provider when the app's setting changes.
 */
export function sandboxProviderOf(ref: string): SandboxKind {
  if (ref.startsWith(PREFIXES.agent37)) return "agent37";
  if (ref.startsWith(PREFIXES.boat)) return "boat";
  return ref.startsWith(PREFIXES.computer) ? "computer" : "vercel";
}

export function toSandboxRef(
  kind: keyof typeof PREFIXES,
  nativeId: string,
): string {
  return `${PREFIXES[kind]}${nativeId}`;
}

export function fromSandboxRef(
  kind: keyof typeof PREFIXES,
  ref: string,
): string {
  if (!ref.startsWith(PREFIXES[kind])) {
    throw new Error(`${ref} is not a ${kind} id`);
  }
  return ref.slice(PREFIXES[kind].length);
}

/** The computer that holds a sandbox: its id is `computer_<computer>_<name>`. */
export function computerIdOf(ref: string): string {
  return fromSandboxRef("computer", ref).split("_")[0] ?? "";
}

/** The ids of all sandboxes on a computer, as a range: from `first` up to, but not including, `end`. */
export function computerSandboxRange(computerId: string): { first: string; end: string } {
  const ofComputer = toSandboxRef("computer", computerId);
  return { first: `${ofComputer}_`, end: `${ofComputer}_\uffff` };
}

/** The name of the container that holds a sandbox on its computer. */
export function computerSandboxName(ref: string): string {
  return fromSandboxRef("computer", ref).split("_")[1] ?? "";
}

/** The snapshot that is taken of a container. Its name is known before it exists. */
export function computerSnapshotRef(containerRef: string): string {
  return `${PREFIXES.computer}${computerIdOf(containerRef)}_${computerSandboxName(containerRef).replace("eva-", "snap")}`;
}

export function missingProviderMessage(kind: SandboxProviderKind): string {
  switch (kind) {
    case "vercel":
      return "Vercel sandbox keys missing: set VERCEL_TOKEN, VERCEL_TEAM_ID and VERCEL_PROJECT_ID.";
    case "agent37":
      return "Agent37 sandbox key missing: set AGENT37_API_KEY on this app or its team.";
    case "boat":
      return "boat sandbox key missing: set BOAT_API_KEY on this app or its team.";
  }
}
