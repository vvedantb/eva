import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * Settings → Grok Bot, as the web page: the routine webhook's POST URL and
 * key (`grokBotActions.setWebhook`), Save, and Clear once either is set
 * (`grokBot.clearSettings`), with the web's toasts. A saved key never comes
 * back: the field stays blank and its hint says one is saved.
 */
export default function GrokBotSettingsScreen() {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const settings = useQuery(api.grokBot.getSettings, {});
  const setWebhook = useAction(api.grokBotActions.setWebhook);
  const clearSettings = useMutation(api.grokBot.clearSettings);
  const [urlDraft, setUrlDraft] = useState<string | null>(null);
  const [key, setKey] = useState("");

  if (settings === undefined) {
    return (
      <View className="flex-1">
        <RouterStackPageHeader title="Grok Bot" fallbackHref="/settings" />
        <CenteredSpinner label="Loading Grok Bot" />
      </View>
    );
  }
  const url = urlDraft ?? settings.url ?? "";

  const save = () => {
    setWebhook({ url, key: key.trim() === "" ? undefined : key })
      .then(() => {
        setKey("");
        toast.success("Grok Bot webhook saved", { id: "grok-bot-webhook" });
      })
      .catch((error: Error) => toast.error(error.message || "Couldn't save webhook", { id: "grok-bot-webhook" }));
  };
  const clear = () => {
    clearSettings({})
      .then(() => {
        setUrlDraft(null);
        setKey("");
        toast.success("Grok Bot webhook cleared", { id: "grok-bot-webhook-clear" });
      })
      .catch((error: Error) => toast.error(error.message || "Couldn't clear webhook", { id: "grok-bot-webhook-clear" }));
  };

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Grok Bot" fallbackHref="/settings" />
      <ScreenContainer>
        <SettingsSection title="Routine webhook">
          <View className="gap-5">
            <View className="gap-1.5">
              <Text className="font-instrument-sans-medium text-sm" style={{ fontWeight: "500" }}>
                POST to
              </Text>
              <Input
                value={url}
                onChangeText={setUrlDraft}
                placeholder="https://api2.cursor.sh/automations/webhook/…"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                accessibilityLabel="POST to"
              />
              <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
                Must be https://api2.cursor.sh/automations/webhook/…
              </Text>
            </View>
            <View className="gap-1.5">
              <Text className="font-instrument-sans-medium text-sm" style={{ fontWeight: "500" }}>
                Key
              </Text>
              <Input
                value={key}
                onChangeText={setKey}
                placeholder={settings.hasKey ? "••••••••" : "crsr_…"}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Key"
              />
              <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
                {settings.hasKey
                  ? "A key is saved. Leave blank to keep it, or paste a new one."
                  : "The routine key. Senders use it as Authorization: Bearer."}
              </Text>
            </View>
            <View className="flex-row justify-end gap-2">
              {settings.hasKey || settings.url ? (
                <Button size="sm" variant="ghost" fullWidth={false} onPress={clear}>
                  Clear
                </Button>
              ) : null}
              <Button size="sm" fullWidth={false} onPress={save}>
                Save
              </Button>
            </View>
          </View>
        </SettingsSection>
      </ScreenContainer>
    </View>
  );
}
