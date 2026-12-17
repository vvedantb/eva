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

/** True when Eva cannot sign in to this connector and nothing else covers it; the only state with a badge. */
export function isConnectorUnavailable({
  source,
  oauthConfigured,
}: ConnectorStatus): boolean {
  return !oauthConfigured && source === "none";
}

/** A team's "Allow writes" choice for one connector that can opt in to writes. */
export interface ConnectorWritesChoice {
  provider: ConnectorProviderId;
  allowWrites: boolean;
}
