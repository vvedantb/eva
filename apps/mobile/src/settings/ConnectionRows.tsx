import { api, type Id } from "@eva/backend";
import {
  isConnectorUnavailable,
  type ConnectorProviderId,
  type ConnectorStatus,
  type ConnectorWritesChoice,
} from "@eva/shared/connectorStatus";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button } from "@vvedantb/native-ui/button";
import { Badge, CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation } from "convex/react";
import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { Text, View } from "react-native";
import { SwitchRow } from "@/ui/SwitchRow";
import { useScheme } from "@/ui/theme";

/**
 * As the web `ConnectionRows`: one row per team connection, with Connect (the
 * provider's sign-in in the browser) or Disconnect for team owners (`canManage`),
 * and an indented "Allow writes" switch under a connected connector that can
 * opt in to writes.
 */
export function ConnectionRows({
  statuses,
  writes,
  returnPath,
  teamId,
  canManage,
}: {
  statuses: ReadonlyArray<ConnectorStatus> | undefined;
  writes: ReadonlyArray<ConnectorWritesChoice>;
  returnPath: string;
  teamId: Id<"teams">;
  canManage: boolean;
}) {
  const theme = EVA_THEME[useScheme()];
  const startOAuth = useMutation(api.connectedAccounts.startOAuth);
  const disconnect = useAction(api.connectedAccounts.disconnect);
  const setWrites = useMutation(api.connectedAccounts.setTeamConnectorWrites);
  const [busy, setBusy] = useState<ConnectorProviderId | null>(null);

  const connect = (provider: ConnectorProviderId, label: string) => {
    if (busy) return;
    setBusy(provider);
    startOAuth({ provider, returnPath, teamId })
      .then((url) => openBrowserAsync(url))
      .catch(() => toast.error(`Couldn't start ${label} sign-in`, { id: `connector-connect-${provider}` }))
      .then(() => setBusy(null));
  };

  const remove = (provider: ConnectorProviderId) => {
    disconnect({ provider, teamId }).then(
      () => toast.success("Disconnected", { id: `connector-disconnect-${provider}` }),
      () => toast.error("Couldn't disconnect", { id: `connector-disconnect-${provider}` }),
    );
  };

  if (statuses === undefined) return <CenteredSpinner label="Loading connections" />;
  return statuses.map((status) => (
    <View key={status.provider} className="gap-3 px-4 py-3">
      <View className="flex-row items-center gap-2">
        <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
          {status.label}
        </Text>
        {isConnectorUnavailable(status) ? <Badge variant="outline">Unavailable</Badge> : null}
      </View>
      {!canManage ? null : status.source === "oauth" ? (
        <View className="flex-row items-center gap-2">
          {status.needsReconnect ? (
            <ConnectButton status={status} busy={busy === status.provider} onPress={connect} />
          ) : null}
          <Button size="sm" variant="outline" fullWidth={false} onPress={() => remove(status.provider)}>
            Disconnect
          </Button>
        </View>
      ) : (
        <ConnectButton status={status} busy={busy === status.provider} onPress={connect} />
      )}
      {status.source === "none"
        ? null
        : writes
            .filter((choice) => choice.provider === status.provider)
            .map((choice) => (
              <View key={choice.provider} className="-mx-4 pl-4">
                <SwitchRow
                  title="Allow writes"
                  checked={choice.allowWrites}
                  disabled={!canManage}
                  onCheckedChange={(allowWrites) => {
                    setWrites({ teamId, provider: status.provider, allowWrites }).catch(() =>
                      toast.error(`Couldn't update ${status.label}`, { id: `team-connector-${status.provider}` }),
                    );
                  }}
                />
              </View>
            ))}
    </View>
  ));
}

function ConnectButton({
  status,
  busy,
  onPress,
}: {
  status: ConnectorStatus;
  busy: boolean;
  onPress: (provider: ConnectorProviderId, label: string) => void;
}) {
  if (!status.oauthConfigured) return null;
  return (
    <Button
      size="sm"
      fullWidth={false}
      disabled={busy}
      onPress={() => onPress(status.provider, status.label)}
    >
      {busy ? "Connecting…" : status.needsReconnect ? "Reconnect" : "Connect"}
    </Button>
  );
}
