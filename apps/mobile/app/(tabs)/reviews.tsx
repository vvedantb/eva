import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconSearch } from "@tabler/icons-react-native";
import { PageHeader } from "@vvedantb/native-ui/layout";
import { HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { ReviewsSection } from "@/reviews/ReviewsSection";
import { SettingsButton } from "@/ui/SettingsButton";
import { TabScreen } from "@vvedantb/native-ui/expo-router";
import { useScheme } from "@/ui/theme";

/**
 * The Reviews tab: the web Reviews pages (pull requests to review), once a
 * section of Sessions. Search, as on Sessions; no "+", as the web. Simple
 * view hides the tab, as the web Reviews route redirects away there.
 */
export default function ReviewsScreen() {
  const router = useRouter();
  const foreground = EVA_THEME[useScheme()].foreground;
  return (
    <TabScreen>
      <PageHeader
        title="Reviews"
        action={
          <View className="flex-row items-center gap-2">
            <HeaderIconButton label="Search" onPress={() => router.push("/search")}>
              <IconSearch size={18} color={foreground} />
            </HeaderIconButton>
            <SettingsButton />
          </View>
        }
      />
      <ReviewsSection />
    </TabScreen>
  );
}
