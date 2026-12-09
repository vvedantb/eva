export type ConnectorProviderId = "linear" | "figma" | "paper";

type ConnectorSource = "oauth" | "env" | "none";

export interface ConnectorStatus {
  provider: ConnectorProviderId;
  label: string;
  oauthConfigured: boolean;
  source: ConnectorSource;
  workspaceName: string | null;
  accountLabel: string | null;
  actor: "user" | "app" | null;
  shared: boolean;
  envKey: string | null;
  envTeamName: string | null;
}

/** A connection's line under its name (Settings → Connections, web and phone). */
export function statusDetail(status: ConnectorStatus): string {
  if (status.source === "oauth") {
    const who = status.accountLabel ?? "you";
    const workspace = status.workspaceName
      ? ` · ${status.workspaceName}`
      : "";
    return `Signed in as ${who}${workspace}`;
  }
  if (status.source === "env") {
    const team = status.envTeamName ?? "team";
    const key = status.envKey ?? "API key";
    return `Using ${team} ${key}`;
  }
  return "Not connected";
}

/** A connection's source badge: Connected, Env key or Not connected. */
export function connectorSourceLabel(source: ConnectorStatus["source"]): string {
  if (source === "oauth") return "Connected";
  if (source === "env") return "Env key";
  return "Not connected";
}
