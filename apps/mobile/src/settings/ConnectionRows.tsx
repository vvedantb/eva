import { api, type Id } from "@eva/backend";
import { connectorBadgeVariant, connectorSourceLabel, statusDetail, type ConnectorProviderId, type ConnectorStatus } from "@eva/shared/connectorStatus";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button } from "@vvedantb/native-ui/button";
import { Badge, CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation } from "convex/react";
import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * As the web `ConnectionRows`: one row per connector with Connect (the
 * provider's sign-in in the browser) or Disconnect. With `teamId` the rows are
 * that team's connections and only owners (`canManage`) get the buttons.
 */
export function ConnectionRows({
  statuses,
  returnPath,
  teamId,
  canManage = true,
}: {
  statuses: ReadonlyArray<ConnectorStatus> | undefined;
  returnPath: string;
  teamId?: Id<"teams">;
  canManage?: boolean;
}) {
  const theme = EVA_THEME[useScheme()];
  const startOAuth = useMutation(api.connectedAccounts.startOAuth);
  const disconnect = useAction(api.connectedAccounts.disconnect);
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
      <View className="gap-1">
        <View className="flex-row items-center gap-2">
          <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
            {status.label}
          </Text>
          <Badge variant={connectorBadgeVariant(status.source)}>{connectorSourceLabel(status.source)}</Badge>
        </View>
        {status.source === "none" ? null : (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {statusDetail(status)}
          </Text>
        )}
        {!status.oauthConfigured && status.source !== "oauth" ? (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {`Eva ${status.label} app is not configured yet.`}
          </Text>
        ) : null}
      </View>
      {!canManage ? null : status.source === "oauth" ? (
        <Button size="sm" variant="outline" fullWidth={false} onPress={() => remove(status.provider)}>
          Disconnect
        </Button>
      ) : (
        <Button
          size="sm"
          fullWidth={false}
          disabled={!status.oauthConfigured || busy === status.provider}
          onPress={() => connect(status.provider, status.label)}
        >
          {busy === status.provider ? "Connecting…" : "Connect"}
        </Button>
      )}
    </View>
  ));
}
