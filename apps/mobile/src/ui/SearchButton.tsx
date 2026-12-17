import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconSearch } from "@tabler/icons-react-native";
import { HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { useRouter } from "expo-router";
import { useScheme } from "@/ui/theme";

/** The header button that opens global search (Inbox and Reviews). */
export function SearchButton() {
  const router = useRouter();
  const foreground = EVA_THEME[useScheme()].foreground;
  return (
    <HeaderIconButton label="Search" onPress={() => router.push("/search")}>
      <IconSearch size={18} color={foreground} />
    </HeaderIconButton>
  );
}
