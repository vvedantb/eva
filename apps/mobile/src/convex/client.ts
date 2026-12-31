import { pingServer, watchSocket } from "@eva/shared/socketWatch";
import { AppState } from "react-native";
import { getActiveProfile, type EnvProfile, PROFILES, type ProfileId } from "@/env/profile";
import { StableConvexClient } from "./StableConvexClient";

const leaveToConvexBackoff = () => {};

type Connection = { profileId: ProfileId; client: StableConvexClient; stopWaking: () => void };

let current: Connection | null = null;

function connect(profile: EnvProfile): Connection {
  const { webSocketConstructor, wake } = watchSocket(WebSocket, {
    ping: () => pingServer(client),
    reconnectNow: leaveToConvexBackoff,
  });
  const client = new StableConvexClient(profile.convexUrl, { unsavedChangesWarning: false, webSocketConstructor });
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") wake();
  });
  return { profileId: profile.id, client, stopWaking: () => appState.remove() };
}

export function getConvexClient(): StableConvexClient {
  current ??= connect(getActiveProfile());
  return current.client;
}

/**
 * Makes `profileId`'s client the active one. Call the returned function once
 * nothing renders with the previous client: Convex throws if a provider that
 * unmounts afterwards clears auth on a closed client.
 */
export function setConvexProfile(profileId: ProfileId): () => void {
  const previous = current;
  if (previous?.profileId === profileId) return () => {};
  previous?.stopWaking();
  current = connect(PROFILES[profileId]);
  return () => void previous?.client.close();
}
