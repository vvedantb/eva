export type ConnectorProviderId =
  | "linear"
  | "figma"
  | "paper"
  | "sentry"
  | "posthog"
  | "vercel"
  | "axiom"
  | "supabase";

type ConnectorSource = "oauth" | "team" | "env" | "none";

export interface ConnectorStatus {
  provider: ConnectorProviderId;
  label: string;
  oauthConfigured: boolean;
  source: ConnectorSource;
  workspaceName: string | null;
  accountLabel: string | null;
  actor: "user" | "app" | null;
  envKey: string | null;
  teamName: string | null;
  needsReconnect: boolean;
}

/** A connection's line under its name (Settings → Connections, web and phone). */
export function statusDetail(status: ConnectorStatus): string {
  if (status.needsReconnect) return "Sign-in expired";
  if (status.source === "oauth") {
    const who = status.accountLabel ?? "you";
    const workspace = status.workspaceName
      ? ` · ${status.workspaceName}`
      : "";
    return `Signed in as ${who}${workspace}`;
  }
  if (status.source === "team") {
    const account = status.accountLabel ? ` · ${status.accountLabel}` : "";
    const team = status.teamName ? ` (${status.teamName})` : "";
    return `Using team connection${team}${account}`;
  }
  if (status.source === "env") {
    const team = status.teamName ?? "team";
    const key = status.envKey ?? "API key";
    return `Using ${team} ${key}`;
  }
  return "Not connected";
}

/** A connection's badge: Reconnect needed, Connected, Team, Env key, Unavailable or Not connected. */
export function connectorSourceLabel({
  source,
  needsReconnect,
  oauthConfigured,
}: ConnectorStatus): string {
  if (needsReconnect) return "Reconnect needed";
  if (source === "oauth") return "Connected";
  if (source === "team") return "Team";
  if (source === "env") return "Env key";
  if (!oauthConfigured) return "Unavailable";
  return "Not connected";
}

/** The source badge's variant, the same on web and phone. */
export function connectorBadgeVariant({
  source,
  needsReconnect,
}: ConnectorStatus): "default" | "secondary" | "outline" | "destructive" {
  if (needsReconnect) return "destructive";
  if (source === "oauth") return "default";
  if (source === "none") return "outline";
  return "secondary";
}
