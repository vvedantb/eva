import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useAuth } from "@clerk/expo";
import {
  IconDots,
  IconGitPullRequest,
  IconInbox,
  IconTerminal2,
} from "@tabler/icons-react-native";
import { GlassBlurProvider } from "@vvedantb/native-ui/floating";
import {
  FloatingTabBar,
  type FloatingTabBarProps,
} from "@vvedantb/native-ui/tab-bar";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import type { ColorValue } from "react-native";
import { EnsureUser } from "@/auth/EnsureUser";
import { WelcomeSetup } from "@/onboarding/WelcomeSetup";
import { useReportLastCrash } from "@/logging/useReportLastCrash";
import { useAppBadge, usePush } from "@/push/push";

type TabIconProps = { color: ColorValue; size: number };

const iconColor = (color: ColorValue) =>
  typeof color === "string" ? color : undefined;

const renderTabBar = (props: FloatingTabBarProps) => (
  <FloatingTabBar {...props} />
);
const inboxIcon = ({ color, size }: TabIconProps) => (
  <IconInbox color={iconColor(color)} size={size} />
);
const workIcon = ({ color, size }: TabIconProps) => (
  <IconTerminal2 color={iconColor(color)} size={size} />
);
const moreIcon = ({ color, size }: TabIconProps) => (
  <IconDots color={iconColor(color)} size={size} />
);
const reviewsIcon = ({ color, size }: TabIconProps) => (
  <IconGitPullRequest color={iconColor(color)} size={size} />
);

function SignedInEffects() {
  usePush();
  useAppBadge();
  useReportLastCrash();
  return null;
}

export default function TabsLayout() {
  const { isSignedIn } = useAuth({ treatPendingAsSignedOut: false });
  const simpleNavigation = useSimpleViewPart("navigation");
  if (!isSignedIn) return <Redirect href="/sign-in" />;
  return (
    <EnsureUser>
      <GlassBlurProvider>
        <SignedInEffects />
        <WelcomeSetup />
        <Tabs screenOptions={{ headerShown: false }} tabBar={renderTabBar}>
          <Tabs.Screen
            name="index"
            options={{ title: "Inbox", tabBarIcon: inboxIcon }}
          />
          <Tabs.Screen
            name="sessions"
            options={{ title: "Work", tabBarIcon: workIcon }}
          />
          <Tabs.Screen
            name="reviews"
            options={{ title: "Reviews", tabBarIcon: reviewsIcon, href: simpleNavigation ? null : undefined }}
          />
          <Tabs.Screen
            name="more"
            options={{ title: "More", tabBarIcon: moreIcon }}
          />
        </Tabs>
      </GlassBlurProvider>
    </EnsureUser>
  );
}
