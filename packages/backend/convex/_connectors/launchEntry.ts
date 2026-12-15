import type { Infer } from "convex/values";
import type {
  appConnectorSettingValidator,
  repoConnectorSettingValidator,
  teamConnectorSettingValidator,
} from "../_validators/tableFields";
import type { PickedConnectorToken } from "./pick";
import {
  CONNECTOR_PROVIDERS,
  CONNECTORS,
  connectorMcpUrl,
  type ConnectorProvider,
} from "./providers";

export type AppConnectorSetting = Infer<typeof appConnectorSettingValidator>;
type TeamConnectorSetting = Infer<typeof teamConnectorSettingValidator>;
type RepoConnectorSetting = Infer<typeof repoConnectorSettingValidator>;

/** The team decides which connectors its apps get and whether they write; each app sets only its scope. */
export function appConnectorSettings(
  team: readonly TeamConnectorSetting[],
  repo: readonly RepoConnectorSetting[],
): AppConnectorSetting[] {
  return CONNECTOR_PROVIDERS.map((provider) => {
    const teamSetting = team.find((setting) => setting.provider === provider);
    return {
      provider,
      enabled: teamSetting?.enabled,
      allowWrites: teamSetting?.allowWrites,
      scope: repo.find((setting) => setting.provider === provider)?.scope,
    };
  });
}

/** Sandbox env var holding the connector MCP list (read by `callback-src/evaMcp.ts`). */
export const EVA_CONNECTOR_MCP_ENV = "EVA_CONNECTOR_MCP";

export interface ConnectorMcpEntry {
  name: ConnectorProvider;
  label: string;
  url: string;
  auth: string;
}

/**
 * Where Eva forwards one connector's MCP traffic. `readTools` is set when Eva
 * must hide and block write tools itself: the read tool names the server does
 * not mark `readOnlyHint`.
 */
export interface ConnectorUpstream {
  url: string;
  auth: string;
  readTools: string[] | null;
}

function settingFor(
  provider: ConnectorProvider,
  settings: readonly AppConnectorSetting[],
): AppConnectorSetting | undefined {
  return settings.find((setting) => setting.provider === provider);
}

export function isConnectorEnabled(
  provider: ConnectorProvider,
  settings: readonly AppConnectorSetting[],
): boolean {
  return (
    settingFor(provider, settings)?.enabled ??
    CONNECTORS[provider].defaultEnabled
  );
}

/** Writes stay blocked unless the connector allows them or the repo opted in. */
export function isConnectorReadOnly(
  provider: ConnectorProvider,
  settings: readonly AppConnectorSetting[],
): boolean {
  const writes = CONNECTORS[provider].writes.kind;
  if (writes === "allowed") return false;
  if (writes === "never") return true;
  return settingFor(provider, settings)?.allowWrites !== true;
}

/**
 * Sandboxes reach connectors through Eva at `<prefix><provider>`, so Eva adds
 * a live token to every request. Provider tokens never enter the sandbox, and
 * short-lived ones (Paper: 5 minutes) outlive the chat's long-running daemon.
 */
export const CONNECTOR_GATEWAY_PATH_PREFIX = "/api/connector-mcp/";

export function connectorUpstream(
  provider: ConnectorProvider,
  token: PickedConnectorToken,
  settings: readonly AppConnectorSetting[],
): ConnectorUpstream | null {
  const spec = CONNECTORS[provider];
  if (!isConnectorEnabled(provider, settings)) return null;
  if (token.source === "env" && !spec.mcpAcceptsEnvKey) return null;
  const readOnly = isConnectorReadOnly(provider, settings);
  const gate =
    readOnly &&
    spec.writes.kind === "optIn" &&
    spec.writes.readOnlyVia.kind === "proxy"
      ? spec.writes.readOnlyVia
      : null;
  return {
    url: connectorMcpUrl(
      provider,
      settingFor(provider, settings)?.scope ?? null,
      readOnly,
    ),
    auth: token.token,
    readTools: gate ? [...gate.readTools] : null,
  };
}

/** The sandbox's MCP entry for one connector, or null when it is not injected. */
export function connectorMcpEntry(
  provider: ConnectorProvider,
  token: PickedConnectorToken,
  settings: readonly AppConnectorSetting[],
  gateway: { baseUrl: string; auth: string },
): ConnectorMcpEntry | null {
  if (!connectorUpstream(provider, token, settings)) return null;
  return {
    name: provider,
    label: CONNECTORS[provider].label,
    url: `${gateway.baseUrl}${CONNECTOR_GATEWAY_PATH_PREFIX}${provider}`,
    auth: gateway.auth,
  };
}
