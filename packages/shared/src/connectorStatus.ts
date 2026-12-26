export type ConnectorProviderId =
  | "linear"
  | "figma"
  | "paper"
  | "sentry"
  | "posthog"
  | "vercel"
  | "axiom"
  | "supabase"
  | "github"
  | "convex";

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

type ConnectorGroupId = "planning" | "design" | "monitoring" | "hosting";

const CONNECTOR_GROUP_TITLES: Record<ConnectorGroupId, string> = {
  planning: "Planning",
  design: "Design",
  monitoring: "Monitoring",
  hosting: "Hosting and data",
};

const CONNECTOR_GROUP_ORDER: ConnectorGroupId[] = [
  "planning",
  "design",
  "monitoring",
  "hosting",
];

const CONNECTOR_GROUP: Record<ConnectorProviderId, ConnectorGroupId> = {
  linear: "planning",
  figma: "design",
  paper: "design",
  sentry: "monitoring",
  posthog: "monitoring",
  axiom: "monitoring",
  vercel: "hosting",
  supabase: "hosting",
  github: "hosting",
  convex: "hosting",
};

export interface ConnectorSection {
  title: string;
  statuses: ConnectorStatus[];
}

/** Groups connectors into titled sections, in section order; empty sections are dropped. */
export function groupConnectors(
  statuses: ReadonlyArray<ConnectorStatus>,
): ConnectorSection[] {
  return CONNECTOR_GROUP_ORDER.map((group) => ({
    title: CONNECTOR_GROUP_TITLES[group],
    statuses: statuses.filter((s) => CONNECTOR_GROUP[s.provider] === group),
  })).filter((section) => section.statuses.length > 0);
}

/** A connector counts as connected when a sign-in or env credential covers it. */
export function isConnectorConnected({ source }: ConnectorStatus): boolean {
  return source !== "none";
}
