import { normalizeAIModel, storedTraitsFromRepoDefaults, type api, type Doc } from "@eva/backend";
import { FALLBACK_GIT_BASE_BRANCH, appLeafName, repoDisplayLabel, DEFAULT_SANDBOX_SIZE, SANDBOX_SIZE_OPTIONS } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useDraftField } from "@eva/shared/draftField";
import { isAppRepo, PR_REVIEW_SWITCH, withAddedDomain } from "@eva/shared/repoSettings";
import { IconSettings, IconX } from "@vvedantb/native-ui/icons";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsField, SettingsSection } from "@vvedantb/native-ui/layout";
import {
  CenteredSpinner,
  Input,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetRow,
  SheetTitle,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import type { FunctionArgs } from "convex/server";
import { useWhileMounted } from "@eva/shared/whileMounted";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { BaseBranchChip } from "@/chat/BranchChips";
import { ModelChip } from "@/chat/ModelChip";
import { SandboxProviderField } from "@/settings/SandboxProviderField";
import { useUpdateRepoConfig } from "@/settings/useUpdateRepoConfig";
import { SwitchRow } from "@/ui/SwitchRow";
import { AveRepoSwitchRow } from "@/settings/AveRepoSwitchRow";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";

type Repo = Doc<"githubRepos">;
type ConfigFields = Omit<FunctionArgs<typeof api.githubRepos.updateConfig>, "repoId">;

export default function RepositorySettingsScreen() {
  const { repos, repo, setRepo } = useRepoParam();
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Repository" fallbackHref="/settings/app-settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading apps" />
      ) : !repo ? (
        <SettingsEmptyState icon={IconSettings} title="No repos" />
      ) : (
        <ScreenContainer>
          <View className="gap-8">
            <RepoPicker repos={repos} value={repo} onChange={setRepo} />
            <RepositorySettings key={repo._id} repo={repo} />
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function RepositorySettings({ repo }: { repo: Repo }) {
  const update = useUpdateRepoConfig();
  const [renaming, setRenaming] = useState(false);
  const save = (fields: ConfigFields) =>
    update({ repoId: repo._id, ...fields }).catch((failure: Error) => {
      toast.error("Couldn't save settings", { id: "repo-config" });
      throw failure;
    });
  const commit = (fields: ConfigFields) => {
    save(fields).catch(() => undefined);
  };
  const savedProject = repo.deploymentProjectName ?? "";
  const project = useDraftField(savedProject, (text) => {
    const deploymentProjectName = text.trim();
    if (deploymentProjectName !== savedProject) return save({ deploymentProjectName });
  });
  const sandboxSize = repo.sandboxSize ?? DEFAULT_SANDBOX_SIZE;
  return (
    <>
      <SettingsSection title="Name">
        <SettingsField label={repoDisplayLabel(repo)}>
          <Button size="sm" variant="secondary" fullWidth={false} onPress={() => setRenaming(true)}>
            Rename
          </Button>
        </SettingsField>
      </SettingsSection>
      <SettingsSection title="Defaults">
        <View className="gap-5">
          <SettingsField label="Base branch">
            <View className="flex-row">
              <BaseBranchChip
                repoId={repo._id}
                value={repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH}
                onChange={(branch) => commit({ defaultBaseBranch: branch || undefined })}
              />
            </View>
          </SettingsField>
          <SettingsField label="Default model">
            <View className="flex-row">
              <ModelChip
                repoId={repo._id}
                model={normalizeAIModel(repo.defaultModel)}
                traits={storedTraitsFromRepoDefaults(repo)}
                onModelChange={(model) => commit({ defaultModel: model })}
                onTraitsChange={(partial) =>
                  commit({
                    defaultReasoningLevel: partial.effortLevel,
                    defaultThinkingEnabled: partial.thinkingEnabled,
                    defaultUse1mContext: partial.use1mContext,
                    defaultFastMode: partial.fastMode,
                  })
                }
              />
            </View>
          </SettingsField>
        </View>
      </SettingsSection>
      <SettingsSection title="Sandboxes" bodyVariant="list">
        <SwitchRow
          title="Agent memory"
          checked={repo.agentMemoryEnabled === true}
          onCheckedChange={(on) => commit({ agentMemoryEnabled: on })}
        />
        <AveRepoSwitchRow repoId={repo._id} />
      </SettingsSection>
      <SettingsSection title="Pull requests" bodyVariant="list">
        <SwitchRow
          title={PR_REVIEW_SWITCH.title}
          description={PR_REVIEW_SWITCH.description}
          checked={repo.prReviewEnabled === true}
          onCheckedChange={(on) => commit({ prReviewEnabled: on })}
        />
      </SettingsSection>
      <SettingsSection title="This app">
        <View className="gap-5">
          {isAppRepo(repo) ? (
            <SettingsField label="Deployment project">
              <Input
                accessibilityLabel="Deployment project"
                placeholder="e.g. my-vercel-project"
                autoCapitalize="none"
                autoCorrect={false}
                value={project.value}
                onChangeText={project.setDraft}
                onEndEditing={project.commit}
              />
            </SettingsField>
          ) : null}
          <SandboxProviderField repo={repo} />
          <SettingsField label="Sandbox size" description="Applies to new sandboxes.">
            <View>
              {SANDBOX_SIZE_OPTIONS.map((size) => (
                <SheetRow
                  key={size.value}
                  title={size.label}
                  active={sandboxSize === size.value}
                  onPress={() => commit({ sandboxSize: size.value })}
                />
              ))}
            </View>
          </SettingsField>
          <DomainsField domains={repo.domains ?? []} onChange={(domains) => commit({ domains })} />
        </View>
      </SettingsSection>
      <Sheet open={renaming} onOpenChange={setRenaming}>
        <SheetContent>{renaming ? <RenameApp repo={repo} onDone={() => setRenaming(false)} /> : null}</SheetContent>
      </Sheet>
    </>
  );
}

function DomainsField({ domains, onChange }: { domains: string[]; onChange: (domains: string[]) => void }) {
  const theme = EVA_THEME[useScheme()];
  const [draft, setDraft] = useState("");
  const add = () => {
    const next = withAddedDomain(domains, draft);
    if (!next) return;
    onChange(next);
    setDraft("");
  };
  return (
    <SettingsField label="Domains">
      <View className="gap-2">
        {domains.length > 0 ? (
          <View className="flex-row flex-wrap gap-1.5">
            {domains.map((domain) => (
              <View
                key={domain}
                className="flex-row items-center gap-1 rounded-md border py-1 pl-2"
                style={{ borderColor: theme.border }}
              >
                <Text className="font-instrument-sans text-xs" style={{ color: theme.foreground }}>
                  {domain}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${domain}`}
                  hitSlop={8}
                  onPress={() => onChange(domains.filter((item) => item !== domain))}
                  className="px-1.5 active:opacity-70"
                >
                  <IconX size={12} color={theme.mutedForeground} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        <View className="flex-row items-center gap-2">
          <View className="flex-1">
            <Input
              accessibilityLabel="Add a domain"
              placeholder="example.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={add}
              returnKeyType="done"
            />
          </View>
          <Button size="sm" variant="secondary" fullWidth={false} disabled={draft.trim() === ""} onPress={add}>
            Add
          </Button>
        </View>
      </View>
    </SettingsField>
  );
}

function RenameApp({ repo, onDone }: { repo: Repo; onDone: () => void }) {
  const update = useUpdateRepoConfig();
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const [value, setValue] = useState(repo.label ?? "");
  const finish = useWhileMounted(onDone);
  const [saving, setSaving] = useState(false);
  const fallbackName = appLeafName(repo);
  const save = () => {
    setSaving(true);
    update({ repoId: repo._id, label: value }).then(
      () => {
        finish();
      },
      () => {
        toast.error("Couldn't save display name", { id: "repo-label-save" });
        setSaving(false);
      },
    );
  };
  return (
    <>
      <SheetHeader>
        <SheetTitle>Rename</SheetTitle>
      </SheetHeader>
      <SheetBody contentContainerClassName="gap-2">
        <SettingsField label="Display name">
          <Input
            accessibilityLabel="Display name"
            placeholder={fallbackName}
            autoFocus
            value={value}
            onChangeText={setValue}
            onSubmitEditing={save}
            returnKeyType="done"
          />
        </SettingsField>
        <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
          {`Shown in the sidebar instead of ${fallbackName}. Leave empty to use the default.`}
        </Text>
      </SheetBody>
      <SheetFooter>
        <Button variant="outline" disabled={saving} onPress={onDone}>
          Cancel
        </Button>
        <Button loading={saving} disabled={saving} onPress={save}>
          Save
        </Button>
      </SheetFooter>
    </>
  );
}
