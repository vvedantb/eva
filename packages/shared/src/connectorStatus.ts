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

type ConnectorGroupId = "planning" | "design" | "monitoring" | "hosting";

/** Section order and titles on the team Connections page (web and phone). */
const CONNECTOR_GROUP_TITLES: Record<ConnectorGroupId, string> = {
  planning: "Planning",
  design: "Design",
  monitoring: "Monitoring",
  hosting: "Hosting and data",
};

/** Which section each connector sits in; the record type makes a new connector pick one. */
const CONNECTOR_GROUP: Record<ConnectorProviderId, ConnectorGroupId> = {
  linear: "planning",
  figma: "design",
  paper: "design",
  sentry: "monitoring",
  posthog: "monitoring",
  axiom: "monitoring",
  vercel: "hosting",
  supabase: "hosting",
};

export interface ConnectorSection {
  title: string;
  statuses: ConnectorStatus[];
}

/** Groups connectors into titled sections, in section order; empty sections are dropped. */
export function groupConnectors(
  statuses: ReadonlyArray<ConnectorStatus>,
): ConnectorSection[] {
  return (Object.keys(CONNECTOR_GROUP_TITLES) as ConnectorGroupId[])
    .map((group) => ({
      title: CONNECTOR_GROUP_TITLES[group],
      statuses: statuses.filter((s) => CONNECTOR_GROUP[s.provider] === group),
    }))
    .filter((section) => section.statuses.length > 0);
}

/** A connector counts as connected when a sign-in or env credential covers it. */
export function isConnectorConnected({ source }: ConnectorStatus): boolean {
  return source !== "none";
}
