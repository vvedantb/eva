import type { SandboxProviderKind } from "./provider";

const PREFIXES: Record<Exclude<SandboxProviderKind, "vercel">, string> = {
  agent37: "agent37_",
};

/**
 * Which provider owns a stored sandbox or snapshot id. Vercel ids are stored
 * bare, as they always were; every other provider's id carries its prefix. So
 * a sandbox stays on its provider when the app's setting changes.
 */
export function sandboxProviderOf(ref: string): SandboxProviderKind {
  return ref.startsWith(PREFIXES.agent37) ? "agent37" : "vercel";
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
