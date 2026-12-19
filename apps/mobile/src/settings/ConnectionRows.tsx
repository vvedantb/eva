import { api, type Id } from "@eva/backend";
import {
  groupConnectors,
  isConnectorConnected,
  isConnectorUnavailable,
  type ConnectorProviderId,
  type ConnectorStatus,
  type ConnectorWritesChoice,
} from "@eva/shared/connectorStatus";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button } from "@vvedantb/native-ui/button";
import {
  Badge,
  CenteredSpinner,
  Sheet,
  SheetBody,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation } from "convex/react";
import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { View } from "react-native";
import { ConfigureRow, ConfigureSection, ConfigureStatus } from "@/ui/ConfigureList";
import { SwitchRow } from "@/ui/SwitchRow";
import { useScheme } from "@/ui/theme";

/**
 * As the web `ConnectionRows`: connectors in titled sections, one pressable row
 * each (name, status). A row opens a sheet with Connect (the provider's sign-in
 * in the browser), Reconnect or Disconnect for team owners (`canManage`), and the
 * "Allow writes" switch for a connected connector that can opt in to writes.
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
  const [openProvider, setOpenProvider] = useState<ConnectorProviderId | null>(null);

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
  const openStatus = statuses.find((status) => status.provider === openProvider);
  const openChoice =
    openStatus && isConnectorConnected(openStatus)
      ? writes.find((choice) => choice.provider === openStatus.provider)
      : undefined;
  return (
    <View className="gap-6 px-4 py-2">
      {groupConnectors(statuses).map((section) => (
        <ConfigureSection key={section.title} title={section.title}>
          {section.statuses.map((status) => {
            const connected = isConnectorConnected(status);
            return (
              <ConfigureRow
                key={status.provider}
                title={status.label}
                status={connected ? "Connected" : "Not connected"}
                tone={connected ? "success" : "muted"}
                configurable={connected}
                statusExtra={isConnectorUnavailable(status) ? <Badge variant="outline">Unavailable</Badge> : null}
                onPress={() => setOpenProvider(status.provider)}
              />
            );
          })}
        </ConfigureSection>
      ))}
      <Sheet open={openStatus !== undefined} onOpenChange={(open) => !open && setOpenProvider(null)}>
        <SheetContent className="gap-3 px-3">
          {openStatus ? (
            <>
              <SheetHeader className="px-2">
                <SheetTitle>{openStatus.label}</SheetTitle>
              </SheetHeader>
              <SheetBody>
                <View className="gap-3 px-2">
                  <StatusLine status={openStatus} />
                  {!canManage ? null : openStatus.source === "oauth" ? (
                    <View className="flex-row items-center gap-2">
                      {openStatus.needsReconnect ? (
                        <ConnectButton status={openStatus} busy={busy === openStatus.provider} onPress={connect} />
                      ) : null}
                      <Button size="sm" variant="outline" fullWidth={false} onPress={() => remove(openStatus.provider)}>
                        Disconnect
                      </Button>
                    </View>
                  ) : (
                    <ConnectButton status={openStatus} busy={busy === openStatus.provider} onPress={connect} />
                  )}
                </View>
                {openChoice ? (
                  <SwitchRow
                    title="Allow writes"
                    checked={openChoice.allowWrites}
                    disabled={!canManage}
                    onCheckedChange={(allowWrites) => {
                      setWrites({ teamId, provider: openStatus.provider, allowWrites }).catch(() =>
                        toast.error(`Couldn't update ${openStatus.label}`, { id: `team-connector-${openStatus.provider}` }),
                      );
                    }}
                  />
                ) : null}
              </SheetBody>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </View>
  );
}

function StatusLine({ status }: { status: ConnectorStatus }) {
  const connected = isConnectorConnected(status);
  return (
    <View className="flex-row items-center gap-2">
      <ConfigureStatus status={connected ? "Connected" : "Not connected"} tone={connected ? "success" : "muted"} />
      {isConnectorUnavailable(status) ? <Badge variant="outline">Unavailable</Badge> : null}
    </View>
  );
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
