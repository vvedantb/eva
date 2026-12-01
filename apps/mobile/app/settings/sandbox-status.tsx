import { api } from "@eva/backend";
import { ownerLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { awakeSandboxesTitle, keptAwakeLine, turnOffLabel } from "@eva/shared/sandboxAwake";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection, SettingsToggleRow } from "@vvedantb/native-ui/layout";
import { CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * Settings → Sandbox status, as the web page: every awake sandbox you can
 * see, who last kept it awake and how, and when it turns off; the daily stop
 * time when it is on. A tap opens the session, task or project (`/open`).
 */
export default function SandboxStatusSettingsScreen() {
  const router = useRouter();
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const data = useQuery(api.sandboxIdlePause.listAwakeSandboxes, {});
  const autoStop = useQuery(api.sandboxAutoStop.getSandboxAutoStopSettings, {});

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Sandbox status" fallbackHref="/settings" />
      {data === undefined || autoStop === undefined ? (
        <CenteredSpinner label="Loading sandbox status" />
      ) : (
        <ScreenContainer>
          <SettingsSection
            title={awakeSandboxesTitle(data.sandboxes.length)}
            description={autoStop.enabled ? `Daily stop at ${autoStop.time} (${autoStop.timeZone})` : undefined}
            bodyVariant="list"
          >
            {data.sandboxes.length === 0 ? (
              <Text className="font-instrument-sans px-4 py-3 text-sm" style={{ color: muted }}>
                No sandboxes are awake.
              </Text>
            ) : (
              data.sandboxes.map((sandbox) => {
                const href = sandbox.href;
                const row = (
                  <SettingsToggleRow
                    title={sandbox.title}
                    description={`${sandbox.repoLabel} · ${ownerLabel(sandbox.kind)} · ${keptAwakeLine(sandbox)}`}
                    action={
                      <Text className="font-instrument-sans text-xs" style={{ color: muted, fontVariant: ["tabular-nums"] }}>
                        {turnOffLabel(sandbox, data.mode)}
                      </Text>
                    }
                  />
                );
                return href === undefined ? (
                  <View key={sandbox.entityId}>{row}</View>
                ) : (
                  <Pressable
                    key={sandbox.entityId}
                    accessibilityRole="link"
                    accessibilityLabel={`Open ${sandbox.title}`}
                    onPress={() => router.push({ pathname: "/open", params: { href, repo: sandbox.repoId } })}
                    className="active:opacity-70"
                  >
                    {row}
                  </Pressable>
                );
              })
            )}
          </SettingsSection>
        </ScreenContainer>
      )}
    </View>
  );
}
