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

export function isConnectorUnavailable({
  source,
  oauthConfigured,
}: ConnectorStatus): boolean {
  return !oauthConfigured && source === "none";
}

export interface ConnectorWritesChoice {
  provider: ConnectorProviderId;
  allowWrites: boolean;
}
