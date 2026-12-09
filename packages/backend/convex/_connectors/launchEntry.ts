import type { Infer } from "convex/values";
import type { repoConnectorSettingValidator } from "../_validators/tableFields";
import type { PickedConnectorToken } from "./pick";
import {
  CONNECTORS,
  connectorMcpUrl,
  type ConnectorProvider,
} from "./providers";

export type RepoConnectorSetting = Infer<typeof repoConnectorSettingValidator>;

/** Sandbox env var holding the connector MCP list (read by `callback-src/evaMcp.ts`). */
export const EVA_CONNECTOR_MCP_ENV = "EVA_CONNECTOR_MCP";

export interface ConnectorMcpEntry {
  name: ConnectorProvider;
  label: string;
  url: string;
  auth: string;
  readOnlyProxy: boolean;
}

function settingFor(
  provider: ConnectorProvider,
  settings: readonly RepoConnectorSetting[],
): RepoConnectorSetting | undefined {
  return settings.find((setting) => setting.provider === provider);
}

export function isConnectorEnabled(
  provider: ConnectorProvider,
  settings: readonly RepoConnectorSetting[],
): boolean {
  return (
    settingFor(provider, settings)?.enabled ??
    CONNECTORS[provider].defaultEnabled
  );
}

/** Writes stay blocked unless the connector allows them or the repo opted in. */
export function isConnectorReadOnly(
  provider: ConnectorProvider,
  settings: readonly RepoConnectorSetting[],
): boolean {
  const writes = CONNECTORS[provider].writes;
  if (writes === "allowed") return false;
  if (writes === "never") return true;
  return settingFor(provider, settings)?.allowWrites !== true;
}

/** The sandbox's MCP entry for one connector, or null when it is not injected. */
export function connectorMcpEntry(
  provider: ConnectorProvider,
  token: PickedConnectorToken,
  settings: readonly RepoConnectorSetting[],
): ConnectorMcpEntry | null {
  const spec = CONNECTORS[provider];
  if (!isConnectorEnabled(provider, settings)) return null;
  if (token.source === "env" && !spec.mcpAcceptsEnvKey) return null;
  return {
    name: provider,
    label: spec.label,
    url: connectorMcpUrl(provider, settingFor(provider, settings)?.scope ?? null),
    auth: token.token,
    readOnlyProxy:
      spec.writes === "optIn" && isConnectorReadOnly(provider, settings),
  };
}
