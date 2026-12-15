import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection } from "@vvedantb/native-ui/layout";
import { useQuery } from "convex/react";
import { Text, View } from "react-native";
import { ConnectionRows } from "@/settings/ConnectionRows";
import { useScheme } from "@/ui/theme";

/**
 * Settings → Connections, as the web page: the user's own sign-ins, each
 * with its source badge and line and Connect or Disconnect. Team connections
 * live on each team's Connections tab.
 */
export default function ConnectionsSettingsScreen() {
  const theme = EVA_THEME[useScheme()];
  const statuses = useQuery(api.connectedAccounts.listStatuses, {});
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Connections" fallbackHref="/settings" />
      <ScreenContainer>
        <View className="gap-4">
          <SettingsSection title="Apps" bodyVariant="list">
            <ConnectionRows statuses={statuses} returnPath="/settings/connections" />
          </SettingsSection>
          <Text className="font-instrument-sans px-1 text-xs" style={{ color: theme.mutedForeground }}>
            These sign-ins are yours only. Team owners connect shared accounts on the team&apos;s Connections tab.
          </Text>
        </View>
      </ScreenContainer>
    </View>
  );
}
