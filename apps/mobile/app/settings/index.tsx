import { clearLastResults } from "@eva/shared/pagedColumns";
import { api } from "@eva/backend";
import { useAuth, useUser } from "@clerk/expo";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection, SettingsToggleRow } from "@vvedantb/native-ui/layout";
import { ConfirmDialog, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { clearAppBadge, getPushToken } from "@/push/push";
import { AccentSwatches, AppearanceTiles } from "@/settings/AppearanceTiles";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { PlanUsageRow } from "@/chat/UsageSheet";
import { APP_SETTINGS_PAGES, HOME_PAGES, SETTINGS_PAGES } from "@/settings/settingsPages";
import { UnreadIcon } from "@/settings/UnreadIcon";

/**
 * The web settings a phone needs, with the web section names and copy:
 * Appearance (Theme), the web rail's plan usage, the web's other pages as rows
 * (`SETTINGS_PAGES`), the web home pages (Codebases, Artifacts, What's New with its unread
 * dot, Feedback), Email
 * (Notifications), the Push switch in place of the web's desktop pop-ups, and
 * the account. A stack screen, opened by the gear
 * in the Inbox tab header (`SettingsButton`), so it has Back and no tab bar.
 */
export default function SettingsScreen() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { user } = useUser();
  const unregister = useMutation(api.push.unregister);
  const prefs = useQuery(api.auth.getNotificationPrefs, {});
  const setPrefs = useMutation(api.auth.setNotificationPrefs).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.auth.getNotificationPrefs, {});
    if (current) store.setQuery(api.auth.getNotificationPrefs, {}, { ...current, ...args });
  });
  const pushOn = prefs?.push ?? true;
  const togglePush = (push: boolean) => void setPrefs({ push });
  const emailOn = prefs?.email ?? true;
  const toggleEmail = (email: boolean) => void setPrefs({ email });
  const productUpdatesOn = prefs?.productUpdates ?? false;
  const toggleProductUpdates = (productUpdates: boolean) => void setPrefs({ productUpdates });
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const changelog = useQuery(api.changelog.getLatestChangelog, {});

  const handleSignOut = async () => {
    const token = await getPushToken({ ask: false });
    if (token) await unregister({ token });
    await clearAppBadge();
    clearLastResults();
    await signOut();
  };

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Settings" fallbackHref="/" />
      <ScreenContainer>
        <View className="gap-8">
          <SettingsSection title="Appearance">
            <AppearanceTiles />
          </SettingsSection>
          <SettingsSection title="Customize">
            <AccentSwatches />
          </SettingsSection>
          <PlanUsageRow />
          <SettingsSection title={null} bodyVariant="list">
            {SETTINGS_PAGES.map((page) => (
              <SubmenuRow key={page.title} icon={page.icon} title={page.title} onPress={() => router.push(page.href)} />
            ))}
          </SettingsSection>
          <SettingsSection title="App" bodyVariant="list">
            {APP_SETTINGS_PAGES.map((page) => (
              <SubmenuRow key={page.title} icon={page.icon} title={page.title} onPress={() => router.push(page.href)} />
            ))}
          </SettingsSection>
          <SettingsSection title={null} bodyVariant="list">
            <SubmenuRow
              icon={HOME_PAGES.codebases.icon}
              title={HOME_PAGES.codebases.title}
              onPress={() => router.push(HOME_PAGES.codebases.href)}
            />
            <SubmenuRow
              icon={HOME_PAGES.artifacts.icon}
              title={HOME_PAGES.artifacts.title}
              onPress={() => router.push(HOME_PAGES.artifacts.href)}
            />
            <SubmenuRow
              leading={<UnreadIcon icon={HOME_PAGES.whatsNew.icon} unread={changelog?.show === true} />}
              title={HOME_PAGES.whatsNew.title}
              onPress={() => router.push(HOME_PAGES.whatsNew.href)}
            />
            <SubmenuRow
              icon={HOME_PAGES.feedback.icon}
              title={HOME_PAGES.feedback.title}
              onPress={() => router.push(HOME_PAGES.feedback.href)}
            />
          </SettingsSection>
          <SettingsSection title="Email" bodyVariant="list">
            <SettingsToggleRow
              title="Notifications"
              checked={emailOn}
              disabled={prefs === undefined}
              onCheckedChange={toggleEmail}
              action={<SettingsSwitch checked={emailOn} disabled={prefs === undefined} onCheckedChange={toggleEmail} />}
            />
            <SettingsToggleRow
              title="Product updates"
              checked={productUpdatesOn}
              disabled={prefs === undefined}
              onCheckedChange={toggleProductUpdates}
              action={<SettingsSwitch checked={productUpdatesOn} disabled={prefs === undefined} onCheckedChange={toggleProductUpdates} />}
            />
          </SettingsSection>
          <SettingsSection
            title="Phone notifications"
            bodyVariant="list"
          >
            <SettingsToggleRow
              title="Push"
              checked={pushOn}
              disabled={prefs === undefined}
              onCheckedChange={togglePush}
              action={<SettingsSwitch checked={pushOn} disabled={prefs === undefined} onCheckedChange={togglePush} />}
            />
          </SettingsSection>
          <SettingsSection title="Account" description={user?.primaryEmailAddress?.emailAddress ?? "Signed in"}>
            <Button variant="outline" size="lg" onPress={() => setConfirmSignOut(true)}>
              Sign out
            </Button>
          </SettingsSection>
        </View>
      </ScreenContainer>
      <ConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        title="Sign out?"
        description="This phone stops getting Eva notifications until you sign in again."
        confirmLabel="Sign out"
        variant="destructive"
        onConfirm={() => void handleSignOut()}
      />
    </View>
  );
}
