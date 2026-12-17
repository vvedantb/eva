export type ConnectorProviderId =
  | "linear"
  | "figma"
  | "paper"
  | "sentry"
  | "posthog"
  | "vercel"
  | "axiom"
  | "supabase";

type ConnectorSource = "oauth" | "env" | "none";

export interface ConnectorStatus {
  provider: ConnectorProviderId;
  label: string;
  oauthConfigured: boolean;
  source: ConnectorSource;
  needsReconnect: boolean;
}

/** A connection's badge: Reconnect needed, Connected, Env key, Unavailable or Not connected. */
export function connectorSourceLabel({
  source,
  needsReconnect,
  oauthConfigured,
}: ConnectorStatus): string {
  if (needsReconnect) return "Reconnect needed";
  if (source === "oauth") return "Connected";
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
