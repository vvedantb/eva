import { api, type Doc } from "@eva/backend";
import { formatChipToken, systemSkillTokenId } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconSparkles } from "@tabler/icons-react-native";
import { SettingsSection } from "@vvedantb/native-ui/layout";
import { Button } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { openExternalUrl } from "@/openExternalUrl";
import { useScheme } from "@/ui/theme";

const EVA_SETUP_SKILL = "eva-setup";

/** The web `EvaConfigSection`: the repo's `.eva/config.json` on GitHub, or Set up with Eva. */
export function CommandsSection({ app }: { app: Doc<"githubRepos"> }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const start = useMutation(api.chats.start);
  const [starting, setStarting] = useState(false);
  const evaConfig = app.evaConfig;
  const setUp = () => {
    setStarting(true);
    start({ repoId: app._id, title: "Set up with Eva", prompt: formatChipToken("slash", EVA_SETUP_SKILL, systemSkillTokenId(EVA_SETUP_SKILL)) })
      .then(({ sessionId }) => router.push({ pathname: "/chat/[target]", params: { target: sessionId } }))
      .catch((error: Error) => {
        toast.error(error.message || "Couldn't start a session");
        setStarting(false);
      });
  };
  return (
    <SettingsSection
      title="Commands"
      action={
        evaConfig ? undefined : (
          <Button size="sm" fullWidth={false} disabled={starting} leftIcon={<IconSparkles size={14} color={theme.primaryForeground} />} onPress={setUp}>
            Set up with Eva
          </Button>
        )
      }
    >
      {evaConfig ? (
        <View className="gap-2">
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {"Managed by "}
            <Text
              accessibilityRole="link"
              className="font-mono"
              style={{ color: theme.primary }}
              onPress={() => void openExternalUrl(`https://github.com/${app.owner}/${app.name}/blob/${evaConfig.ref}/.eva/config.json`)}
            >
              .eva/config.json
            </Text>
            {` on ${evaConfig.ref}. `}
            {evaConfig.appListed === false ? "This app is not in the file yet. Add it to set its commands." : "Edit the file to change this app's commands."}
          </Text>
          {evaConfig.error ? (
            <Text className="font-mono rounded-lg px-3 py-2 text-xs" style={{ color: theme.destructive, backgroundColor: theme.muted }}>
              {evaConfig.error}
            </Text>
          ) : null}
        </View>
      ) : (
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          This repo has no .eva/config.json yet. Set up with Eva to write it.
        </Text>
      )}
    </SettingsSection>
  );
}
