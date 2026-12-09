import type { Infer } from "convex/values";
import type { connectorProviderValidator } from "../_validators/tableFields";

export type ConnectorProvider = Infer<typeof connectorProviderValidator>;

export const CONNECTOR_PROVIDERS = ["linear", "figma", "paper"] as const;

/**
 * How Eva identifies itself to the provider's OAuth server.
 * - `secret`: a registered app; client id and secret live in Convex env.
 * - `metadata`: a public client whose id is the URL of Eva's client metadata
 *   document (MCP "client ID metadata document"). Nothing to register.
 */
type ConnectorClient =
  | { kind: "secret"; idEnv: string; secretEnv: string }
  | { kind: "metadata" };

interface ConnectorSpec {
  label: string;
  mcpUrl: string;
  /** Prefix of the `<PREFIX>_AUTH` / `<PREFIX>_URL` sandbox env pair. */
  mcpEnvPrefix: string;
  /** Sandbox env var that also gets the OAuth token for CLI/REST use. */
  apiKeyEnv: string | null;
  envKeys: readonly string[];
  /** Whether the official MCP accepts an env key (PAT) as its bearer. */
  mcpAcceptsEnvKey: boolean;
  client: ConnectorClient;
  authorizeUrl: string;
  tokenUrl: string;
  refreshUrl: string;
  revokeUrl: string | null;
  scopes: string;
  /** Extra params on authorize, token and refresh requests. */
  extraParams: Record<string, string>;
}

/** Team/repo env keys that satisfy the env-var fallback, first key wins. */
export const CONNECTOR_ENV_KEYS = {
  linear: ["LINEAR_API_KEY", "LINEAR_TOKEN"],
  figma: ["FIGMA_API_KEY", "FIGMA_TOKEN"],
  paper: [],
} as const satisfies Record<ConnectorProvider, readonly string[]>;

const PAPER_MCP_URL = "https://mcp.paper.design";
const PAPER_LOGIN = "https://login.paper.design/oauth2";

export const CONNECTORS: Record<ConnectorProvider, ConnectorSpec> = {
  linear: {
    label: "Linear",
    mcpUrl: "https://mcp.linear.app/mcp",
    mcpEnvPrefix: "LINEAR_MCP",
    apiKeyEnv: "LINEAR_API_KEY",
    envKeys: CONNECTOR_ENV_KEYS.linear,
    mcpAcceptsEnvKey: true,
    client: {
      kind: "secret",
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
    mcpEnvPrefix: "FIGMA_MCP",
    apiKeyEnv: "FIGMA_API_KEY",
    envKeys: CONNECTOR_ENV_KEYS.figma,
    mcpAcceptsEnvKey: false,
    client: {
      kind: "secret",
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
    mcpEnvPrefix: "PAPER_MCP",
    apiKeyEnv: null,
    envKeys: CONNECTOR_ENV_KEYS.paper,
    mcpAcceptsEnvKey: false,
    client: { kind: "metadata" },
    authorizeUrl: `${PAPER_LOGIN}/authorize`,
    tokenUrl: `${PAPER_LOGIN}/token`,
    refreshUrl: `${PAPER_LOGIN}/token`,
    revokeUrl: `${PAPER_LOGIN}/revoke`,
    scopes: "openid profile email offline_access",
    extraParams: { resource: PAPER_MCP_URL },
  },
};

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
  if (client.kind === "metadata") return metadataClientId() !== null;
  return Boolean(process.env[client.idEnv] && process.env[client.secretEnv]);
}

/** `clientSecret` is null for public (metadata-document) clients. */
export function readOAuthClient(provider: ConnectorProvider): {
  clientId: string;
  clientSecret: string | null;
} {
  const spec = CONNECTORS[provider];
  if (spec.client.kind === "metadata") {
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
