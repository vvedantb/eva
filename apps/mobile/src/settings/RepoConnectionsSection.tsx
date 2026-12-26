import { api, type Id } from "@eva/backend";
import { ConvexDeploymentRows } from "@/settings/ConvexDeploymentRows";
import { useDraftField } from "@eva/shared/draftField";
import { SettingsField, SettingsSection } from "@vvedantb/native-ui/layout";
import { Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { View } from "react-native";

type RepoConnector = FunctionReturnType<typeof api.connectedAccounts.listRepoConnectors>[number];

export function RepoConnectionsSection({ repoId }: { repoId: Id<"githubRepos"> }) {
  const connectors = useQuery(api.connectedAccounts.listRepoConnectors, { repoId });
  const convex = useQuery(api.convexDeployments.forRepo, { repoId });
  const scoped = (connectors ?? []).filter((connector) => connector.status.source !== "none" && connector.scopeField);
  if (scoped.length === 0 && !convex) return null;
  return (
    <SettingsSection title="Connections">
      {scoped.map((connector) => (
        <ConnectorScopeField key={`${repoId}-${connector.status.provider}`} repoId={repoId} connector={connector} />
      ))}
      {convex ? (
        <ConvexDeploymentRows key={`${repoId}-convex`} repoId={repoId} canManage={convex.canManage} picked={convex.picked} />
      ) : null}
    </SettingsSection>
  );
}

function ConnectorScopeField({
  repoId,
  connector: { status, scope, scopeField },
}: {
  repoId: Id<"githubRepos">;
  connector: RepoConnector;
}) {
  const setScope = useMutation(api.connectedAccounts.setRepoConnectorScope);
  const saved = scope ?? "";
  const field = useDraftField(saved, (text) => {
    const next = text.trim();
    if (next === saved) return;
    return setScope({ repoId, provider: status.provider, scope: next }).catch((failure: Error) => {
      toast.error(`Couldn't update ${status.label}`, { id: `repo-connector-${status.provider}` });
      throw failure;
    });
  });
  return (
    <View className="pb-3">
      <SettingsField label={`${status.label} · ${scopeField?.label ?? ""}`}>
        <Input
          accessibilityLabel={`${status.label} ${scopeField?.label ?? ""}`}
          placeholder={scopeField?.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          value={field.value}
          onChangeText={field.setDraft}
          onEndEditing={field.commit}
        />
      </SettingsField>
    </View>
  );
}
