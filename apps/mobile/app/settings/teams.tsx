import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronRight, IconPlus, IconUsers } from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import { Button, CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { TextEntrySheet } from "@/settings/TextEntrySheet";
import { RepoLogo } from "@/ui/RepoLogo";
import { useScheme } from "@/ui/theme";

/**
 * The web Teams page at phone width: your teams (logo, name, your role), a tap
 * opens the team; New Team (or Create Team when there are none) opens the
 * web's Create Team form.
 */
export default function TeamsSettingsScreen() {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const teams = useQuery(api.teams.list, {});
  const createTeam = useMutation(api.teams.create);
  const [creating, setCreating] = useState(false);
  const create = (name: string) =>
    createTeam({ name }).then(
      () => null,
      (error: Error) => error.message || "Couldn't create the team.",
    );
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Teams" fallbackHref="/settings" />
      {teams === undefined ? (
        <CenteredSpinner label="Loading teams" />
      ) : (
        <ScreenContainer>
          <View className="gap-6">
            {teams.length === 0 ? (
              <SettingsSection title={null} bodyVariant="list">
                <SettingsEmptyState
                  icon={IconUsers}
                  title="No teams yet"
                  description="Create a team to collaborate on codebases."
                  action={
                    <Button size="sm" fullWidth={false} leftIcon={<IconPlus size={16} color={theme.primaryForeground} />} onPress={() => setCreating(true)}>
                      Create Team
                    </Button>
                  }
                />
              </SettingsSection>
            ) : (
              <>
                <Button leftIcon={<IconPlus size={16} color={theme.primaryForeground} />} onPress={() => setCreating(true)}>
                  New Team
                </Button>
                <SettingsSection title={null} bodyVariant="list">
                  {teams.map((team) => (
                    <Pressable
                      key={team._id}
                      accessibilityRole="button"
                      onPress={() => router.push({ pathname: "/settings/team/[teamId]", params: { teamId: team._id } })}
                      className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
                    >
                      <RepoLogo
                        logoUrl={team.logoUrl ?? undefined}
                        size={28}
                        fallback={
                          <View className="size-7 items-center justify-center rounded-md" style={{ backgroundColor: theme.muted }}>
                            <IconUsers size={14} color={theme.mutedForeground} />
                          </View>
                        }
                      />
                      <View className="min-w-0 flex-1">
                        <Text numberOfLines={1} className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                          {team.displayName ?? team.name}
                        </Text>
                        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                          {team.userRole}
                        </Text>
                      </View>
                      <IconChevronRight size={16} color={theme.mutedForeground} />
                    </Pressable>
                  ))}
                </SettingsSection>
              </>
            )}
          </View>
        </ScreenContainer>
      )}
      <TextEntrySheet
        open={creating}
        onOpenChange={setCreating}
        title="Create Team"
        placeholder="Team name"
        submitLabel="Create"
        busyLabel="Creating..."
        emptyError="Team name is required"
        onSubmit={create}
      />
    </View>
  );
}
