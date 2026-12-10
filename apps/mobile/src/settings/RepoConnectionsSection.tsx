import { api, type Id } from "@eva/backend";
import { statusDetail } from "@eva/shared/connectorStatus";
import { SettingsField, SettingsSection } from "@vvedantb/native-ui/layout";
import { Badge, CenteredSpinner, Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { View } from "react-native";
import { SwitchRow } from "@/ui/SwitchRow";

type RepoConnector = FunctionReturnType<typeof api.connectedAccounts.listRepoConnectors>[number];
type ConnectorChange = Omit<FunctionArgs<typeof api.connectedAccounts.setRepoConnector>, "repoId" | "provider">;

/** As the web MCP Config page: which of the user's connections this app's sandboxes get, and how. */
export function RepoConnectionsSection({ repoId }: { repoId: Id<"githubRepos"> }) {
  const connectors = useQuery(api.connectedAccounts.listRepoConnectors, { repoId });
  const setRepoConnector = useMutation(api.connectedAccounts.setRepoConnector);
  return (
    <SettingsSection title="Connections" bodyVariant="list">
      {connectors === undefined ? (
        <CenteredSpinner label="Loading connections" />
      ) : (
        connectors.map((connector) => (
          <RepoConnectionRow
            key={connector.status.provider}
            connector={connector}
            onChange={(change) => {
              setRepoConnector({ repoId, provider: connector.status.provider, ...change }).catch(() =>
                toast.error(`Couldn't update ${connector.status.label}`, {
                  id: `repo-connector-${connector.status.provider}`,
                }),
              );
            }}
          />
        ))
      )}
    </SettingsSection>
  );
}

function RepoConnectionRow({ connector, onChange }: { connector: RepoConnector; onChange: (change: ConnectorChange) => void }) {
  const { status, enabled, readOnly, writes, scope, scopeField } = connector;
  return (
    <View>
      <SwitchRow
        title={status.label}
        description={statusDetail(status)}
        checked={enabled}
        onCheckedChange={(next) => onChange({ enabled: next })}
      />
      {enabled && readOnly ? (
        <View className="flex-row px-4 pb-3">
          <Badge variant="secondary">Read-only</Badge>
        </View>
      ) : null}
      {enabled && scopeField ? (
        <View className="px-4 pb-3">
          <SettingsField label={scopeField.label}>
            <Input
              key={scope ?? ""}
              accessibilityLabel={`${status.label} ${scopeField.label}`}
              placeholder={scopeField.placeholder}
              autoCapitalize="none"
              autoCorrect={false}
              defaultValue={scope ?? ""}
              onEndEditing={(event) => {
                const next = event.nativeEvent.text.trim();
                if (next !== (scope ?? "")) onChange({ scope: next });
              }}
            />
          </SettingsField>
        </View>
      ) : null}
      {enabled && writes === "optIn" ? (
        <SwitchRow title="Allow writes" checked={!readOnly} onCheckedChange={(allow) => onChange({ allowWrites: allow })} />
      ) : null}
    </View>
  );
}
