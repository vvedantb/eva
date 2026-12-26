import type { Infer } from "convex/values";
import type { connectorProviderValidator } from "../_validators/tableFields";

export type ConnectorProvider = Infer<typeof connectorProviderValidator>;

export const CONNECTOR_PROVIDERS = [
  "linear",
  "figma",
  "paper",
  "sentry",
  "posthog",
  "vercel",
  "axiom",
  "supabase",
  "github",
  "convex",
] as const;

type ConnectorClient =
  | {
      kind: "registeredApp";
      idEnv: string;
      secretEnv: string;
      secretIn: "basicAuth" | "body";
    }
  | { kind: "clientMetadataDocument" };

type ReadOnlyVia =
  | { kind: "proxy"; readTools: readonly string[] }
  | { kind: "urlQuery"; param: string; value: string };

type ConnectorWrites =
  | { kind: "allowed" }
  | { kind: "never" }
  | { kind: "optIn"; readOnlyVia: ReadOnlyVia };

const PROXY_READ_ONLY: ConnectorWrites = {
  kind: "optIn",
  readOnlyVia: { kind: "proxy", readTools: [] },
};

type ConnectorScope =
  | { kind: "urlPath"; label: string; placeholder: string; pattern: RegExp }
  | {
      kind: "urlQuery";
      param: string;
      label: string;
      placeholder: string;
      pattern: RegExp;
    };

type ConnectorProfile = { kind: "userInfo"; url: string } | { kind: "none" };

interface ConnectorOAuth {
  client: ConnectorClient;
  profile: ConnectorProfile;
  authorizeUrl: string;
  tokenUrl: string;
  refreshUrl: string;
  revokeUrl: string | null;
  scopes: string;
  extraParams: Record<string, string>;
}

interface ConnectorSpec {
  label: string;
  /** Null when the connection serves only Eva's own tools and agents get no MCP server from it. */
  mcpUrl: string | null;
  writes: ConnectorWrites;
  scope: ConnectorScope | null;
  envKeys: readonly string[];
  mcpAcceptsEnvKey: boolean;
  oauth: ConnectorOAuth | null;
}

export const CONNECTOR_ENV_KEYS = {
  linear: ["LINEAR_API_KEY", "LINEAR_TOKEN"],
  figma: ["FIGMA_API_KEY", "FIGMA_TOKEN"],
  paper: [],
  sentry: [],
  posthog: [],
  vercel: [],
  axiom: [],
  supabase: ["SUPABASE_ACCESS_TOKEN"],
  github: [],
  convex: [],
} as const satisfies Record<ConnectorProvider, readonly string[]>;

const LINEAR_MCP_ORIGIN = "https://mcp.linear.app";
export const LINEAR_MCP_URL = `${LINEAR_MCP_ORIGIN}/mcp`;
const PAPER_MCP_URL = "https://mcp.paper.design";
const PAPER_LOGIN = "https://login.paper.design/oauth2";
const POSTHOG_OAUTH = "https://oauth.posthog.com/oauth";
const POSTHOG_READ_SCOPES = [
  "query",
  "insight",
  "dashboard",
  "event_definition",
  "property_definition",
  "feature_flag",
  "experiment",
  "cohort",
  "project",
  "organization",
  "error_tracking",
  "logs",
  "survey",
  "annotation",
  "action",
  "user",
].map((name) => `${name}:read`);
const VERCEL_MCP_URL = "https://mcp.vercel.com";
const AXIOM_OAUTH = "https://authorization.axiom.co/oauth2";
const AXIOM_MCP_URL = "https://mcp.axiom.co/mcp";
const GITHUB_OAUTH = "https://github.com/login/oauth";
const CONVEX_DASHBOARD_OAUTH = "https://dashboard.convex.dev/oauth/authorize";
const SUPABASE_API = "https://api.supabase.com/v1/oauth";
const SUPABASE_MCP_URL = "https://mcp.supabase.com/mcp";
const SUPABASE_SCOPES = [
  "organizations:read",
  "projects:read",
  "database:read",
  "database:write",
  "analytics:read",
  "secrets:read",
  "edge_functions:read",
  "edge_functions:write",
  "environment:read",
  "environment:write",
  "storage:read",
];

export const CONNECTORS: Record<ConnectorProvider, ConnectorSpec> = {
  linear: {
    label: "Linear",
    mcpUrl: LINEAR_MCP_URL,
    writes: { kind: "allowed" },
    scope: null,
    envKeys: CONNECTOR_ENV_KEYS.linear,
    mcpAcceptsEnvKey: true,
    oauth: {
      client: { kind: "clientMetadataDocument" },
      profile: { kind: "none" },
      authorizeUrl: `${LINEAR_MCP_ORIGIN}/authorize`,
      tokenUrl: `${LINEAR_MCP_ORIGIN}/token`,
      refreshUrl: `${LINEAR_MCP_ORIGIN}/token`,
      revokeUrl: `${LINEAR_MCP_ORIGIN}/token`,
      scopes: "read write",
      extraParams: { resource: LINEAR_MCP_URL },
    },
  },
  figma: {
    label: "Figma",
    mcpUrl: "https://mcp.figma.com/mcp",
    writes: { kind: "allowed" },
    scope: null,
    envKeys: CONNECTOR_ENV_KEYS.figma,
    mcpAcceptsEnvKey: false,
    oauth: null,
  },
  paper: {
    label: "Paper",
    mcpUrl: PAPER_MCP_URL,
    writes: PROXY_READ_ONLY,
    scope: null,
    envKeys: CONNECTOR_ENV_KEYS.paper,
    mcpAcceptsEnvKey: false,
    oauth: {
      profile: { kind: "userInfo", url: `${PAPER_LOGIN}/userinfo` },
      client: { kind: "clientMetadataDocument" },
      authorizeUrl: `${PAPER_LOGIN}/authorize`,
      tokenUrl: `${PAPER_LOGIN}/token`,
      refreshUrl: `${PAPER_LOGIN}/token`,
      revokeUrl: `${PAPER_LOGIN}/revoke`,
      scopes: "openid profile email offline_access",
      extraParams: { resource: PAPER_MCP_URL },
    },
  },
  sentry: {
    label: "Sentry",
    mcpUrl: "https://mcp.sentry.dev/mcp",
    writes: PROXY_READ_ONLY,
    scope: {
      kind: "urlPath",
      label: "Organization or organization/project",
      placeholder: "evalucom/carepulse-web",
      pattern: /^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*)?$/i,
    },
    envKeys: CONNECTOR_ENV_KEYS.sentry,
    mcpAcceptsEnvKey: false,
    oauth: {
      profile: { kind: "none" },
      client: { kind: "clientMetadataDocument" },
      authorizeUrl: "https://mcp.sentry.dev/oauth/authorize",
      tokenUrl: "https://mcp.sentry.dev/oauth/token",
      refreshUrl: "https://mcp.sentry.dev/oauth/token",
      revokeUrl: "https://mcp.sentry.dev/oauth/token",
      scopes: "org:read project:write team:write event:write",
      extraParams: {},
    },
  },
  posthog: {
    label: "PostHog",
    mcpUrl: "https://mcp.posthog.com/mcp?readonly=true",
    writes: { kind: "never" },
    scope: {
      kind: "urlQuery",
      param: "project_id",
      label: "Project ID",
      placeholder: "12345",
      pattern: /^\d+$/,
    },
    envKeys: CONNECTOR_ENV_KEYS.posthog,
    mcpAcceptsEnvKey: false,
    oauth: {
      profile: { kind: "userInfo", url: `${POSTHOG_OAUTH}/userinfo/` },
      client: { kind: "clientMetadataDocument" },
      authorizeUrl: `${POSTHOG_OAUTH}/authorize/`,
      tokenUrl: `${POSTHOG_OAUTH}/token/`,
      refreshUrl: `${POSTHOG_OAUTH}/token/`,
      revokeUrl: `${POSTHOG_OAUTH}/revoke/`,
      scopes: ["openid", "profile", "email", ...POSTHOG_READ_SCOPES].join(" "),
      extraParams: { resource: "https://mcp.posthog.com/mcp" },
    },
  },
  vercel: {
    label: "Vercel",
    mcpUrl: VERCEL_MCP_URL,
    writes: {
      kind: "optIn",
      readOnlyVia: {
        kind: "proxy",
        readTools: [
          "list_teams",
          "list_projects",
          "get_project",
          "list_deployments",
          "get_deployment",
          "get_deployment_build_logs",
          "get_runtime_logs",
          "get_runtime_errors",
          "search_vercel_documentation",
          "web_fetch_vercel_url",
        ],
      },
    },
    scope: {
      kind: "urlPath",
      label: "Team/project",
      placeholder: "evalucom/carepulse-web",
      pattern: /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9._-]*$/i,
    },
    envKeys: CONNECTOR_ENV_KEYS.vercel,
    mcpAcceptsEnvKey: false,
    oauth: {
      profile: {
        kind: "userInfo",
        url: "https://api.vercel.com/login/oauth/userinfo",
      },
      client: { kind: "clientMetadataDocument" },
      authorizeUrl: "https://vercel.com/oauth/authorize",
      tokenUrl: "https://vercel.com/api/login/oauth/token",
      refreshUrl: "https://vercel.com/api/login/oauth/token",
      revokeUrl: "https://vercel.com/api/login/oauth/token/revoke",
      scopes: "openid email profile offline_access",
      extraParams: { resource: `${VERCEL_MCP_URL}/` },
    },
  },
  axiom: {
    label: "Axiom",
    mcpUrl: AXIOM_MCP_URL,
    writes: {
      kind: "optIn",
      readOnlyVia: {
        kind: "proxy",
        readTools: ["queryDataset", "queryMetrics"],
      },
    },
    scope: null,
    envKeys: CONNECTOR_ENV_KEYS.axiom,
    mcpAcceptsEnvKey: false,
    oauth: {
      profile: { kind: "userInfo", url: `${AXIOM_OAUTH}/userinfo` },
      client: { kind: "clientMetadataDocument" },
      authorizeUrl: `${AXIOM_OAUTH}/authorize`,
      tokenUrl: `${AXIOM_OAUTH}/token`,
      refreshUrl: `${AXIOM_OAUTH}/token`,
      revokeUrl: `${AXIOM_OAUTH}/revoke`,
      scopes: "openid email profile offline_access",
      extraParams: { resource: AXIOM_MCP_URL },
    },
  },
  supabase: {
    label: "Supabase",
    mcpUrl: SUPABASE_MCP_URL,
    writes: {
      kind: "optIn",
      readOnlyVia: { kind: "urlQuery", param: "read_only", value: "true" },
    },
    scope: {
      kind: "urlQuery",
      param: "project_ref",
      label: "Project ref",
      placeholder: "abcdefghijklmnopqrst",
      pattern: /^[a-z]{20}$/,
    },
    envKeys: CONNECTOR_ENV_KEYS.supabase,
    mcpAcceptsEnvKey: true,
    oauth: {
      profile: { kind: "none" },
      client: {
        kind: "registeredApp",
        idEnv: "SUPABASE_CLIENT_ID",
        secretEnv: "SUPABASE_CLIENT_SECRET",
        secretIn: "basicAuth",
      },
      authorizeUrl: `${SUPABASE_API}/authorize`,
      tokenUrl: `${SUPABASE_API}/token`,
      refreshUrl: `${SUPABASE_API}/token`,
      revokeUrl: null,
      scopes: SUPABASE_SCOPES.join(" "),
      extraParams: { resource: SUPABASE_MCP_URL },
    },
  },
  github: {
    label: "GitHub",
    mcpUrl: "https://api.githubcopilot.com/mcp/",
    writes: PROXY_READ_ONLY,
    scope: null,
    envKeys: CONNECTOR_ENV_KEYS.github,
    mcpAcceptsEnvKey: false,
    oauth: {
      profile: { kind: "none" },
      client: {
        kind: "registeredApp",
        idEnv: "GITHUB_CLIENT_ID",
        secretEnv: "GITHUB_CLIENT_SECRET",
        secretIn: "body",
      },
      authorizeUrl: `${GITHUB_OAUTH}/authorize`,
      tokenUrl: `${GITHUB_OAUTH}/access_token`,
      refreshUrl: `${GITHUB_OAUTH}/access_token`,
      revokeUrl: null,
      scopes: "",
      extraParams: {},
    },
  },
  convex: {
    label: "Convex",
    mcpUrl: null,
    writes: { kind: "never" },
    scope: null,
    envKeys: CONNECTOR_ENV_KEYS.convex,
    mcpAcceptsEnvKey: false,
    oauth: {
      profile: { kind: "none" },
      client: {
        kind: "registeredApp",
        idEnv: "CONVEX_OAUTH_CLIENT_ID",
        secretEnv: "CONVEX_OAUTH_CLIENT_SECRET",
        secretIn: "body",
      },
      authorizeUrl: `${CONVEX_DASHBOARD_OAUTH}/team`,
      tokenUrl: "https://api.convex.dev/oauth/token",
      refreshUrl: "https://api.convex.dev/oauth/token",
      revokeUrl: null,
      scopes: "",
      extraParams: {},
    },
  },
};

export function normalizeConnectorScope(
  provider: ConnectorProvider,
  raw: string,
): string | null {
  const scope = CONNECTORS[provider].scope;
  const value = raw.trim().replace(/^\/+|\/+$/g, "");
  if (!value) return null;
  if (!scope) throw new Error(`${CONNECTORS[provider].label} has no scope`);
  if (!scope.pattern.test(value)) {
    throw new Error(`${scope.label} must look like ${scope.placeholder}`);
  }
  return value;
}

export function connectorMcpUrl(
  provider: ConnectorProvider,
  scopeValue: string | null,
  readOnly: boolean,
): string | null {
  const spec = CONNECTORS[provider];
  if (spec.mcpUrl === null) return null;
  const readOnlyQuery =
    readOnly &&
    spec.writes.kind === "optIn" &&
    spec.writes.readOnlyVia.kind === "urlQuery"
      ? spec.writes.readOnlyVia
      : null;
  if (!(scopeValue && spec.scope) && !readOnlyQuery) return spec.mcpUrl;
  const url = new URL(spec.mcpUrl);
  if (scopeValue && spec.scope?.kind === "urlPath") {
    url.pathname = `${url.pathname.replace(/\/$/, "")}/${scopeValue}`;
  } else if (scopeValue && spec.scope?.kind === "urlQuery") {
    url.searchParams.set(spec.scope.param, scopeValue);
  }
  if (readOnlyQuery) {
    url.searchParams.set(readOnlyQuery.param, readOnlyQuery.value);
  }
  return url.toString();
}

export const CONNECTOR_CLIENT_METADATA_PATH =
  "/api/connectors/oauth/client-metadata.json";
export const CONNECTOR_CALLBACK_PATH = "/api/connectors/oauth/callback";

export function safeConnectorReturnPath(path: string | null | undefined): string {
  if (!path?.startsWith("/teams/") || path.includes("//")) return "/teams";
  return path;
}

function siteUrl(): string | null {
  const url = process.env.CONVEX_SITE_URL;
  return url ? url.replace(/\/$/, "") : null;
}

export function connectorRedirectUri(): string {
  return `${siteUrl() ?? ""}${CONNECTOR_CALLBACK_PATH}`;
}

export function metadataClientId(): string | null {
  const url = siteUrl();
  if (!url?.startsWith("https://")) return null;
  return `${url}${CONNECTOR_CLIENT_METADATA_PATH}`;
}

export function pickEnvToken(
  envVars: Record<string, string>,
  provider: ConnectorProvider,
): string | null {
  for (const key of CONNECTORS[provider].envKeys) {
    const value = envVars[key];
    if (value && value.length > 0) return value;
  }
  return null;
}

export function isOAuthConfigured(provider: ConnectorProvider): boolean {
  const client = CONNECTORS[provider].oauth?.client;
  if (!client) return false;
  if (client.kind === "clientMetadataDocument") return metadataClientId() !== null;
  return Boolean(process.env[client.idEnv] && process.env[client.secretEnv]);
}

export function readOAuthClient(provider: ConnectorProvider): {
  oauth: ConnectorOAuth;
  clientId: string;
  clientSecret: string | null;
} {
  const { label, oauth } = CONNECTORS[provider];
  if (!oauth) throw new Error(`${label} does not support sign-in from Eva.`);
  if (oauth.client.kind === "clientMetadataDocument") {
    const clientId = metadataClientId();
    if (!clientId) {
      throw new Error(
        `${label} sign-in needs CONVEX_SITE_URL on HTTPS, so ${label} can read Eva's client metadata.`,
      );
    }
    return { oauth, clientId, clientSecret: null };
  }
  const clientId = process.env[oauth.client.idEnv];
  const clientSecret = process.env[oauth.client.secretEnv];
  if (!clientId || !clientSecret) {
    throw new Error(
      `${label} OAuth is not configured. Set ${oauth.client.idEnv} and ${oauth.client.secretEnv} in Convex env.`,
    );
  }
  return { oauth, clientId, clientSecret };
}
