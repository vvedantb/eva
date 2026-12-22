import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection } from "@vvedantb/native-ui/layout";
import { SubmenuRow } from "@vvedantb/native-ui/primitives";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { APP_SETTINGS_ENTRY, APP_SETTINGS_PAGES } from "@/settings/settingsPages";

export default function AppSettingsScreen() {
  const router = useRouter();
  return (
    <View className="flex-1">
      <RouterStackPageHeader title={APP_SETTINGS_ENTRY.title} fallbackHref="/settings" />
      <ScreenContainer>
        <SettingsSection title={null} bodyVariant="list">
          {APP_SETTINGS_PAGES.map((page) => (
            <SubmenuRow key={page.title} icon={page.icon} title={page.title} onPress={() => router.push(page.href)} />
          ))}
        </SettingsSection>
      </ScreenContainer>
    </View>
  );
}
