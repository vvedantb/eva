import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconSettings } from "@tabler/icons-react-native";
import { HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { useRouter } from "expo-router";
import { useScheme } from "@/ui/theme";

/** The gear at the end of the Inbox tab header, its one entry: Settings is a stack screen, not a tab. */
export function SettingsButton() {
  const router = useRouter();
  const foreground = EVA_THEME[useScheme()].foreground;
  return (
    <HeaderIconButton label="Settings" onPress={() => router.push("/settings")}>
      <IconSettings size={18} color={foreground} />
    </HeaderIconButton>
  );
}
