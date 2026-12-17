import { api, type Id } from "@eva/backend";
import { SettingsField, SettingsSection } from "@vvedantb/native-ui/layout";
import { Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { View } from "react-native";

/**
 * As the web MCP Config page: the project each connected connector uses in
 * this app. The team's Connections tab decides whether connectors may write.
 */
export function RepoConnectionsSection({ repoId }: { repoId: Id<"githubRepos"> }) {
  const connectors = useQuery(api.connectedAccounts.listRepoConnectors, { repoId });
  const setScope = useMutation(api.connectedAccounts.setRepoConnectorScope);
  const scoped = (connectors ?? []).filter((connector) => connector.status.source !== "none" && connector.scopeField);
  if (scoped.length === 0) return null;
  return (
    <SettingsSection title="Connections">
      {scoped.map(({ status, scope, scopeField }) => (
        <View key={status.provider} className="pb-3">
          <SettingsField label={`${status.label} · ${scopeField?.label ?? ""}`}>
            <Input
              key={scope ?? ""}
              accessibilityLabel={`${status.label} ${scopeField?.label ?? ""}`}
              placeholder={scopeField?.placeholder}
              autoCapitalize="none"
              autoCorrect={false}
              defaultValue={scope ?? ""}
              onEndEditing={(event) => {
                const next = event.nativeEvent.text.trim();
                if (next === (scope ?? "")) return;
                setScope({ repoId, provider: status.provider, scope: next }).catch(() =>
                  toast.error(`Couldn't update ${status.label}`, { id: `repo-connector-${status.provider}` }),
                );
              }}
            />
          </SettingsField>
        </View>
      ))}
    </SettingsSection>
  );
}
