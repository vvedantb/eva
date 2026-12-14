import { api } from "@eva/backend";
import type { SandboxIdlePauseMode } from "@eva/shared";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsField, SettingsSection, SettingsToggleRow } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { View } from "react-native";
import { SettingsSwitch } from "@/settings/SettingsSwitch";

const STOP_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function minutesFromInput(value: string): number | null {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
}

/**
 * Settings → Sandboxes, as the web page: Idle pause (on or off, and the two
 * grace periods, in minutes) and Daily auto-stop (on or off, and the stop
 * time as HH:MM in this phone's timezone, saved with it). Each change saves
 * at once, as the web.
 */
export default function SandboxesSettingsScreen() {
  const settings = useQuery(api.sandboxAutoStop.getSandboxAutoStopSettings, {});
  const save = useMutation(api.sandboxAutoStop.setSandboxAutoStopSettings).withOptimisticUpdate((store, args) => {
    store.setQuery(api.sandboxAutoStop.getSandboxAutoStopSettings, {}, { enabled: args.enabled, time: args.time, timeZone: args.timeZone });
  });
  const idlePause = useQuery(api.sandboxIdlePause.getSandboxIdlePauseSettings, {});
  const saveIdlePause = useMutation(api.sandboxIdlePause.setSandboxIdlePauseSettings).withOptimisticUpdate((store, args) => {
    store.setQuery(api.sandboxIdlePause.getSandboxIdlePauseSettings, {}, args);
  });
  const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

  if (settings === undefined || idlePause === undefined) {
    return (
      <View className="flex-1">
        <RouterStackPageHeader title="Sandboxes" fallbackHref="/settings" />
        <CenteredSpinner label="Loading sandbox settings" />
      </View>
    );
  }

  const saveSettings = (args: { enabled: boolean; time: string; timeZone: string }) =>
    save(args).catch(() => toast.error("Couldn't save sandbox settings", { id: "sandbox-autostop" }));
  const saveIdle = (args: { mode: SandboxIdlePauseMode; afterAgentMinutes: number; afterInteractionMinutes: number }) =>
    saveIdlePause(args).catch(() => toast.error("Couldn't save idle pause settings", { id: "sandbox-idle-pause" }));
  const idleOn = idlePause.mode !== "off";
  const setIdleOn = (on: boolean) => void saveIdle({ ...idlePause, mode: on ? "on" : "off" });
  const setAutoStop = (enabled: boolean) => void saveSettings({ enabled, time: settings.time, timeZone });

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Sandboxes" fallbackHref="/settings" />
      <ScreenContainer>
        <View className="gap-8">
          <SettingsSection title="Idle pause" bodyVariant="list">
            <SettingsToggleRow
              title="Mode"
              checked={idleOn}
              onCheckedChange={setIdleOn}
              action={<SettingsSwitch checked={idleOn} onCheckedChange={setIdleOn} />}
            />
            {idleOn ? (
              <View className="gap-4 px-4 py-3">
                <SettingsField label="Pause after the agent finishes">
                  <Input
                    accessibilityLabel="Pause after the agent finishes, in minutes"
                    keyboardType="number-pad"
                    className="w-24"
                    defaultValue={String(idlePause.afterAgentMinutes)}
                    onChangeText={(value) => {
                      const minutes = minutesFromInput(value);
                      if (minutes !== null) void saveIdle({ ...idlePause, afterAgentMinutes: minutes });
                    }}
                  />
                </SettingsField>
                <SettingsField label="Pause after the last interaction">
                  <Input
                    accessibilityLabel="Pause after the last interaction, in minutes"
                    keyboardType="number-pad"
                    className="w-24"
                    defaultValue={String(idlePause.afterInteractionMinutes)}
                    onChangeText={(value) => {
                      const minutes = minutesFromInput(value);
                      if (minutes !== null) void saveIdle({ ...idlePause, afterInteractionMinutes: minutes });
                    }}
                  />
                </SettingsField>
              </View>
            ) : null}
          </SettingsSection>
          <SettingsSection title="Daily auto-stop" bodyVariant="list">
            <SettingsToggleRow
              title="Enabled"
              checked={settings.enabled}
              onCheckedChange={setAutoStop}
              action={<SettingsSwitch checked={settings.enabled} onCheckedChange={setAutoStop} label="Daily auto-stop" />}
            />
            {settings.enabled ? (
              <View className="px-4 py-3">
                <SettingsField label="Stop time" description={settings.timeZone}>
                  <Input
                    accessibilityLabel="Stop time, HH:MM"
                    keyboardType="numbers-and-punctuation"
                    placeholder="HH:MM"
                    className="w-40"
                    defaultValue={settings.time}
                    onChangeText={(time) => {
                      if (STOP_TIME.test(time)) void saveSettings({ enabled: settings.enabled, time, timeZone });
                    }}
                  />
                </SettingsField>
              </View>
            ) : null}
          </SettingsSection>
        </View>
      </ScreenContainer>
    </View>
  );
}
