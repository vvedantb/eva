import { api } from "@eva/backend";
import { connectorSourceLabel, statusDetail, type ConnectorProviderId } from "@eva/shared/connectorStatus";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection } from "@vvedantb/native-ui/layout";
import { Badge, CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { Text, View } from "react-native";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { useScheme } from "@/ui/theme";

/**
 * Settings → Connections, as the web page: Linear and Figma, each with its
 * source badge and line, Connect (the provider's sign-in in the browser; the
 * row updates once it finishes) or Disconnect and "Share with team" once
 * connected, and the web's note on env keys.
 */
export default function ConnectionsSettingsScreen() {
  const theme = EVA_THEME[useScheme()];
  const statuses = useQuery(api.connectedAccounts.listStatuses, {});
  const startOAuth = useMutation(api.connectedAccounts.startOAuth);
  const disconnect = useAction(api.connectedAccounts.disconnect);
  const setShared = useMutation(api.connectedAccounts.setShared);
  const [busy, setBusy] = useState<ConnectorProviderId | null>(null);

  const connect = (provider: ConnectorProviderId, label: string) => {
    if (busy) return;
    setBusy(provider);
    startOAuth({ provider, returnPath: "/settings/connections" })
      .then((url) => openBrowserAsync(url))
      .catch(() => toast.error(`Couldn't start ${label} sign-in`, { id: `connector-connect-${provider}` }))
      .then(() => setBusy(null));
  };

  const remove = (provider: ConnectorProviderId) => {
    disconnect({ provider }).then(
      () => toast.success("Disconnected", { id: `connector-disconnect-${provider}` }),
      () => toast.error("Couldn't disconnect", { id: `connector-disconnect-${provider}` }),
    );
  };

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Connections" fallbackHref="/settings" />
      <ScreenContainer>
        <View className="gap-4">
          <SettingsSection title="Apps" bodyVariant="list">
            {statuses === undefined ? (
              <CenteredSpinner label="Loading connections" />
            ) : (
              statuses.map((status) => (
                <View key={status.provider} className="gap-3 px-4 py-3">
                  <View className="gap-1">
                    <View className="flex-row items-center gap-2">
                      <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                        {status.label}
                      </Text>
                      <Badge variant={status.source === "oauth" ? "default" : status.source === "env" ? "secondary" : "outline"}>
                        {connectorSourceLabel(status.source)}
                      </Badge>
                    </View>
                    <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                      {statusDetail(status)}
                    </Text>
                    {!status.oauthConfigured && status.source !== "oauth" ? (
                      <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                        {`Eva ${status.label} app is not configured yet. Env key still works.`}
                      </Text>
                    ) : null}
                  </View>
                  {status.source === "oauth" ? (
                    <View className="flex-row items-center justify-between gap-3">
                      <View className="flex-row items-center gap-2">
                        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                          Share with team
                        </Text>
                        <SettingsSwitch
                          checked={status.shared}
                          label={`Share ${status.label} connection with team`}
                          onCheckedChange={(shared) => {
                            setShared({ provider: status.provider, shared }).catch(() =>
                              toast.error("Couldn't update sharing", { id: `connector-share-${status.provider}` }),
                            );
                          }}
                        />
                      </View>
                      <Button size="sm" variant="outline" fullWidth={false} onPress={() => remove(status.provider)}>
                        Disconnect
                      </Button>
                    </View>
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
              ))
            )}
          </SettingsSection>
          <Text className="font-instrument-sans px-1 text-xs" style={{ color: theme.mutedForeground }}>
            Paste a shared LINEAR_API_KEY or FIGMA_API_KEY on a repo&apos;s Environment Variables team tab if you do not want to sign in.
          </Text>
        </View>
      </ScreenContainer>
    </View>
  );
}
