import { api, type Doc } from "@eva/backend";
import { repoDisplayLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconPhoto, IconTerminal2 } from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsField, SettingsSection } from "@vvedantb/native-ui/layout";
import { Button, CenteredSpinner, Input, Textarea } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { View } from "react-native";
import { CommandsSection } from "@/settings/CommandsSection";
import { RepoLogo } from "@/ui/RepoLogo";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";

export default function AppSettingsScreen() {
  const { repos, repo, setRepo } = useRepoParam();
  const full = useQuery(api.githubRepos.get, repo ? { id: repo._id } : "skip");
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="App" fallbackHref="/settings/app-settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading apps" />
      ) : !repo ? (
        <SettingsEmptyState icon={IconTerminal2} title="No repos" />
      ) : (
        <ScreenContainer>
          <View className="gap-6">
            <RepoPicker repos={repos} value={repo} onChange={setRepo} />
            {full ? <AppSettings key={full._id} app={full} /> : <CenteredSpinner label="Loading app" />}
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function AppSettings({ app }: { app: Doc<"githubRepos"> }) {
  const updateConfig = useMutation(api.githubRepos.updateConfig);
  const save = (args: { label?: string; systemPrompt?: string }) => {
    updateConfig({ repoId: app._id, ...args }).catch(() => toast.error("Couldn't save app settings", { id: "app-config-save" }));
  };
  return (
    <View className="gap-6">
      <IdentitySection app={app} onLabel={(label) => save({ label })} />
      <SettingsSection title="Instructions">
        <CommitTextarea
          value={app.systemPrompt ?? ""}
          placeholder="e.g. run pnpm migrate after backend changes"
          onCommit={(systemPrompt) => save({ systemPrompt })}
        />
      </SettingsSection>
      <CommandsSection app={app} />
    </View>
  );
}

function IdentitySection({ app, onLabel }: { app: Doc<"githubRepos">; onLabel: (label: string) => void }) {
  const theme = EVA_THEME[useScheme()];
  const logoUrl = useQuery(api.githubRepos.getLogoUrl, { repoId: app._id });
  const refreshLogo = useMutation(api.githubRepos.refreshLogo);
  const [label, setLabel] = useState<string | null>(null);
  const refresh = () => {
    refreshLogo({ repoId: app._id }).catch(() => toast.error("Couldn't refresh logo", { id: "repo-logo-refresh" }));
  };
  return (
    <SettingsSection title="Identity">
      <View className="gap-5">
        <SettingsField label="Display name">
          <Input
            placeholder={repoDisplayLabel({ name: app.name, rootDirectory: app.rootDirectory })}
            value={label ?? app.label ?? ""}
            onChangeText={setLabel}
            onEndEditing={() => {
              if (label !== null && label !== (app.label ?? "")) onLabel(label);
              setLabel(null);
            }}
          />
        </SettingsField>
        <View className="flex-row items-center gap-3">
          <RepoLogo
            logoUrl={logoUrl ?? undefined}
            size={56}
            fallback={
              <View className="size-14 items-center justify-center rounded-xl" style={{ backgroundColor: theme.muted }}>
                <IconPhoto size={24} color={theme.mutedForeground} />
              </View>
            }
          />
          <Button size="sm" variant="outline" fullWidth={false} onPress={refresh}>
            Refresh from codebase
          </Button>
        </View>
      </View>
    </SettingsSection>
  );
}

function CommitTextarea({ value, placeholder, onCommit }: { value: string; placeholder: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Textarea
      className="font-mono text-xs"
      placeholder={placeholder}
      value={draft ?? value}
      onChangeText={setDraft}
      onEndEditing={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
    />
  );
}
