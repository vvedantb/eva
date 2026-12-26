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

export function appConnectorSettings(
  team: readonly TeamConnectorSetting[],
  repo: readonly RepoConnectorSetting[],
): AppConnectorSetting[] {
  return CONNECTOR_PROVIDERS.map((provider) => {
    return {
      provider,
      allowWrites: team.find((setting) => setting.provider === provider)
        ?.allowWrites,
      scope: repo.find((setting) => setting.provider === provider)?.scope,
    };
  });
}

export const EVA_CONNECTOR_MCP_ENV = "EVA_CONNECTOR_MCP";

export interface ConnectorMcpEntry {
  name: ConnectorProvider;
  label: string;
  url: string;
  auth: string;
}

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

export function isConnectorReadOnly(
  provider: ConnectorProvider,
  settings: readonly AppConnectorSetting[],
): boolean {
  const writes = CONNECTORS[provider].writes.kind;
  if (writes === "allowed") return false;
  if (writes === "never") return true;
  return settingFor(provider, settings)?.allowWrites !== true;
}

export const CONNECTOR_GATEWAY_PATH_PREFIX = "/api/connector-mcp/";

export function connectorUpstream(
  provider: ConnectorProvider,
  token: PickedConnectorToken,
  settings: readonly AppConnectorSetting[],
): ConnectorUpstream | null {
  const spec = CONNECTORS[provider];
  if (token.source === "env" && !spec.mcpAcceptsEnvKey) return null;
  const readOnly = isConnectorReadOnly(provider, settings);
  const url = connectorMcpUrl(
    provider,
    settingFor(provider, settings)?.scope ?? null,
    readOnly,
  );
  if (url === null) return null;
  const gate =
    readOnly &&
    spec.writes.kind === "optIn" &&
    spec.writes.readOnlyVia.kind === "proxy"
      ? spec.writes.readOnlyVia
      : null;
  return {
    url,
    auth: token.token,
    readTools: gate ? [...gate.readTools] : null,
  };
}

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
