import { clearLastResults } from "@eva/shared/pagedColumns";
import { useSyncExternalStore } from "react";
import { setConvexProfile } from "@/convex/client";
import { type EnvProfile, parseProfileId, type ProfileId, setActiveProfile } from "@/env/profile";
import { deviceStorage } from "@/storage/persistedStore";

const STORAGE_KEY = "eva.env.profile";

type EnvState =
  | { kind: "loading" }
  | { kind: "ready" | "switching"; profile: EnvProfile; closePrevious: () => void };

let state: EnvState = { kind: "loading" };
const listeners = new Set<() => void>();

function setState(next: EnvState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useEnvState(): EnvState {
  return useSyncExternalStore(subscribe, () => state);
}

function activate(profileId: ProfileId) {
  const closePrevious = setConvexProfile(profileId);
  clearLastResults();
  setState({ kind: "ready", profile: setActiveProfile(profileId), closePrevious });
}

export async function loadEnvProfile(): Promise<void> {
  if (state.kind !== "loading") return;
  const raw = await deviceStorage.get(STORAGE_KEY).catch(() => null);
  activate(parseProfileId(raw));
}

export async function switchProfile(next: ProfileId): Promise<void> {
  const from = state;
  if (from.kind !== "ready" || from.profile.id === next) return;
  setState({ ...from, kind: "switching" });
  try {
    await deviceStorage.set(STORAGE_KEY, next);
  } catch (error) {
    setState(from);
    throw error;
  }
  activate(next);
}
