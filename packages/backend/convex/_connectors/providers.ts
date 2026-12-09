import type { Infer } from "convex/values";
import type { connectorProviderValidator } from "../_validators/tableFields";

export type ConnectorProvider = Infer<typeof connectorProviderValidator>;

export const CONNECTOR_PROVIDERS = [
  "linear",
  "figma",
  "paper",
  "sentry",
  "posthog",
] as const;

type ConnectorClient =
  | { kind: "registeredApp"; idEnv: string; secretEnv: string }
  | { kind: "clientMetadataDocument" };

type ConnectorWrites = "allowed" | "optIn" | "never";

type ConnectorScope =
  | { kind: "urlPath"; label: string; placeholder: string; pattern: RegExp }
  | {
      kind: "urlQuery";
      param: string;
      label: string;
      placeholder: string;
      pattern: RegExp;
    };

type ConnectorProfile =
  | { kind: "linear" }
  | { kind: "figma" }
  | { kind: "userInfo"; url: string }
  | { kind: "none" };

interface ConnectorSpec {
  label: string;
  mcpUrl: string;
  defaultEnabled: boolean;
  writes: ConnectorWrites;
  scope: ConnectorScope | null;
  profile: ConnectorProfile;
  apiKeyEnv: string | null;
  envKeys: readonly string[];
  mcpAcceptsEnvKey: boolean;
  client: ConnectorClient;
  authorizeUrl: string;
  tokenUrl: string;
  refreshUrl: string;
  revokeUrl: string | null;
  scopes: string;
  extraParams: Record<string, string>;
}

/** Team/repo env keys that satisfy the env-var fallback, first key wins. */
export const CONNECTOR_ENV_KEYS = {
  linear: ["LINEAR_API_KEY", "LINEAR_TOKEN"],
  figma: ["FIGMA_API_KEY", "FIGMA_TOKEN"],
  paper: [],
  sentry: [],
  posthog: [],
} as const satisfies Record<ConnectorProvider, readonly string[]>;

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

export const CONNECTORS: Record<ConnectorProvider, ConnectorSpec> = {
  linear: {
    label: "Linear",
    mcpUrl: "https://mcp.linear.app/mcp",
    defaultEnabled: true,
    writes: "allowed",
    scope: null,
    profile: { kind: "linear" },
    apiKeyEnv: "LINEAR_API_KEY",
    envKeys: CONNECTOR_ENV_KEYS.linear,
    mcpAcceptsEnvKey: true,
    client: {
      kind: "registeredApp",
      idEnv: "LINEAR_CLIENT_ID",
      secretEnv: "LINEAR_CLIENT_SECRET",
    },
    authorizeUrl: "https://linear.app/oauth/authorize",
    tokenUrl: "https://api.linear.app/oauth/token",
    refreshUrl: "https://api.linear.app/oauth/token",
    revokeUrl: "https://api.linear.app/oauth/revoke",
    scopes: "read,write,issues:create,comments:create",
    extraParams: {},
  },
  figma: {
    label: "Figma",
    mcpUrl: "https://mcp.figma.com/mcp",
    defaultEnabled: true,
    writes: "allowed",
    scope: null,
    profile: { kind: "figma" },
    apiKeyEnv: "FIGMA_API_KEY",
    envKeys: CONNECTOR_ENV_KEYS.figma,
    mcpAcceptsEnvKey: false,
    client: {
      kind: "registeredApp",
      idEnv: "FIGMA_CLIENT_ID",
      secretEnv: "FIGMA_CLIENT_SECRET",
    },
    authorizeUrl: "https://www.figma.com/oauth",
    tokenUrl: "https://api.figma.com/v1/oauth/token",
    refreshUrl: "https://api.figma.com/v1/oauth/refresh",
    revokeUrl: null,
    scopes: "file_content:read,current_user:read,file_comments:read",
    extraParams: {},
  },
  paper: {
    label: "Paper",
    mcpUrl: PAPER_MCP_URL,
    defaultEnabled: true,
    writes: "optIn",
    scope: null,
    profile: { kind: "userInfo", url: `${PAPER_LOGIN}/userinfo` },
    apiKeyEnv: null,
    envKeys: CONNECTOR_ENV_KEYS.paper,
    mcpAcceptsEnvKey: false,
    client: { kind: "clientMetadataDocument" },
    authorizeUrl: `${PAPER_LOGIN}/authorize`,
    tokenUrl: `${PAPER_LOGIN}/token`,
    refreshUrl: `${PAPER_LOGIN}/token`,
    revokeUrl: `${PAPER_LOGIN}/revoke`,
    scopes: "openid profile email offline_access",
    extraParams: { resource: PAPER_MCP_URL },
  },
  sentry: {
    label: "Sentry",
    mcpUrl: "https://mcp.sentry.dev/mcp",
    defaultEnabled: false,
    writes: "optIn",
    scope: {
      kind: "urlPath",
      label: "Organization or organization/project",
      placeholder: "evalucom/carepulse-web",
      pattern: /^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*)?$/i,
    },
    profile: { kind: "none" },
    apiKeyEnv: null,
    envKeys: CONNECTOR_ENV_KEYS.sentry,
    mcpAcceptsEnvKey: false,
    client: { kind: "clientMetadataDocument" },
    authorizeUrl: "https://mcp.sentry.dev/oauth/authorize",
    tokenUrl: "https://mcp.sentry.dev/oauth/token",
    refreshUrl: "https://mcp.sentry.dev/oauth/token",
    revokeUrl: "https://mcp.sentry.dev/oauth/token",
    scopes: "org:read project:write team:write event:write",
    extraParams: {},
  },
  posthog: {
    label: "PostHog",
    mcpUrl: "https://mcp.posthog.com/mcp?readonly=true",
    defaultEnabled: false,
    writes: "never",
    scope: {
      kind: "urlQuery",
      param: "project_id",
      label: "Project ID",
      placeholder: "12345",
      pattern: /^\d+$/,
    },
    profile: { kind: "userInfo", url: `${POSTHOG_OAUTH}/userinfo/` },
    apiKeyEnv: null,
    envKeys: CONNECTOR_ENV_KEYS.posthog,
    mcpAcceptsEnvKey: false,
    client: { kind: "clientMetadataDocument" },
    authorizeUrl: `${POSTHOG_OAUTH}/authorize/`,
    tokenUrl: `${POSTHOG_OAUTH}/token/`,
    refreshUrl: `${POSTHOG_OAUTH}/token/`,
    revokeUrl: `${POSTHOG_OAUTH}/revoke/`,
    scopes: ["openid", "profile", "email", ...POSTHOG_READ_SCOPES].join(" "),
    extraParams: { resource: "https://mcp.posthog.com/mcp" },
  },
};

/** Null when the scope is empty; throws when it does not fit the connector. */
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

/** The connector's MCP URL with the repo's scope applied. */
export function connectorMcpUrl(
  provider: ConnectorProvider,
  scopeValue: string | null,
): string {
  const spec = CONNECTORS[provider];
  if (!scopeValue || !spec.scope) return spec.mcpUrl;
  const url = new URL(spec.mcpUrl);
  if (spec.scope.kind === "urlPath") {
    url.pathname = `${url.pathname.replace(/\/$/, "")}/${scopeValue}`;
  } else {
    url.searchParams.set(spec.scope.param, scopeValue);
  }
  return url.toString();
}

export const CONNECTOR_CLIENT_METADATA_PATH =
  "/api/connectors/oauth/client-metadata.json";
export const CONNECTOR_CALLBACK_PATH = "/api/connectors/oauth/callback";

function siteUrl(): string | null {
  const url = process.env.CONVEX_SITE_URL;
  return url ? url.replace(/\/$/, "") : null;
}

export function connectorRedirectUri(): string {
  return `${siteUrl() ?? ""}${CONNECTOR_CALLBACK_PATH}`;
}

/** The client id for a metadata-document client, or null off HTTPS. */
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
  const client = CONNECTORS[provider].client;
  if (client.kind === "clientMetadataDocument") return metadataClientId() !== null;
  return Boolean(process.env[client.idEnv] && process.env[client.secretEnv]);
}

/** `clientSecret` is null for public (metadata-document) clients. */
export function readOAuthClient(provider: ConnectorProvider): {
  clientId: string;
  clientSecret: string | null;
} {
  const spec = CONNECTORS[provider];
  if (spec.client.kind === "clientMetadataDocument") {
    const clientId = metadataClientId();
    if (!clientId) {
      throw new Error(
        `${spec.label} sign-in needs CONVEX_SITE_URL on HTTPS, so ${spec.label} can read Eva's client metadata.`,
      );
    }
    return { clientId, clientSecret: null };
  }
  const clientId = process.env[spec.client.idEnv];
  const clientSecret = process.env[spec.client.secretEnv];
  if (!clientId || !clientSecret) {
    throw new Error(
      `${spec.label} OAuth is not configured. Set ${spec.client.idEnv} and ${spec.client.secretEnv} in Convex env.`,
    );
  }
  return { clientId, clientSecret };
}
