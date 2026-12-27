import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconSettings } from "@vvedantb/native-ui/icons";
import { HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { useRouter } from "expo-router";
import { useScheme } from "@/ui/theme";

export function SettingsButton() {
  const router = useRouter();
  const foreground = EVA_THEME[useScheme()].foreground;
  return (
    <HeaderIconButton label="Settings" onPress={() => router.push("/settings")}>
      <IconSettings size={18} color={foreground} />
    </HeaderIconButton>
  );
}
