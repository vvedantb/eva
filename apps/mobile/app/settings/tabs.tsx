import { api, type Doc, type Id } from "@eva/backend";
import { appTabNameError, parseAppTabPort, slugifyAppTabName } from "@eva/shared/appTabSlug";
import { useDraftField } from "@eva/shared/draftField";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconLayoutNavbar, IconTrash } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsField, SettingsSection } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";

export default function TabsSettingsScreen() {
  const { repos, repo, setRepo } = useRepoParam();
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Tabs" fallbackHref="/settings/app-settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading apps" />
      ) : !repo ? (
        <SettingsEmptyState icon={IconLayoutNavbar} title="No repos" />
      ) : (
        <ScreenContainer>
          <View className="gap-8">
            <RepoPicker repos={repos} value={repo} onChange={setRepo} />
            <AppTabs key={repo._id} repoId={repo._id} />
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function AppTabs({ repoId }: { repoId: Id<"githubRepos"> }) {
  const tabs = useQuery(api.appTabs.list, { repoId });
  if (tabs === undefined) return <CenteredSpinner label="Loading tabs" />;
  const takenSlugs = new Set(tabs.map((tab) => slugifyAppTabName(tab.name)));
  return (
    <>
      <AddTab repoId={repoId} takenSlugs={takenSlugs} />
      <SettingsSection title="Custom tabs" bodyVariant="list">
        {tabs.length > 0 ? (
          tabs.map((tab) => <CustomTabRow key={tab._id} tab={tab} takenSlugs={takenSlugs} />)
        ) : (
          <SettingsEmptyState icon={IconLayoutNavbar} title="No custom tabs yet" />
        )}
      </SettingsSection>
    </>
  );
}

function AddTab({ repoId, takenSlugs }: { repoId: Id<"githubRepos">; takenSlugs: ReadonlySet<string> }) {
  const theme = EVA_THEME[useScheme()];
  const create = useMutation(api.appTabs.create);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [port, setPort] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const parsedPort = parseAppTabPort(port);
  const validationError = appTabNameError(name, takenSlugs);
  const slug = slugifyAppTabName(name);
  const canAdd = !isAdding && name.trim() !== "" && icon.trim() !== "" && parsedPort !== null && validationError === null;
  const formError = validationError ?? submitError;
  const add = () => {
    if (!canAdd || parsedPort === null) return;
    setSubmitError(null);
    setIsAdding(true);
    create({ repoId, name: name.trim(), icon: icon.trim(), port: parsedPort, enabled: true }).then(
      () => {
        setIsAdding(false);
        setName("");
        setIcon("");
        setPort("");
      },
      (error: Error) => {
        setIsAdding(false);
        setSubmitError(error.message || "Failed to add tab");
        toast.error("Couldn't add tab", { id: "app-tab-create" });
      },
    );
  };
  return (
    <SettingsSection
      title="Add a tab"
      footer={
        <View className="flex-row justify-end">
          <Button size="sm" variant="secondary" fullWidth={false} disabled={!canAdd} onPress={add}>
            Add
          </Button>
        </View>
      }
    >
      <View className="gap-5">
        <SettingsField label="Name">
          <Input
            accessibilityLabel="Name"
            placeholder="Supabase"
            editable={!isAdding}
            value={name}
            onChangeText={(next) => {
              setName(next);
              setSubmitError(null);
            }}
          />
        </SettingsField>
        <View className="flex-row gap-3">
          <View className="flex-1">
            <SettingsField label="Icon" description="Tabler name">
              <Input
                accessibilityLabel="Icon"
                placeholder="IconBolt"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isAdding}
                value={icon}
                onChangeText={setIcon}
                className="font-mono text-xs"
              />
            </SettingsField>
          </View>
          <View className="w-28">
            <SettingsField label="Port">
              <Input accessibilityLabel="Port" placeholder="53432" keyboardType="number-pad" editable={!isAdding} value={port} onChangeText={setPort} />
            </SettingsField>
          </View>
        </View>
        {slug && !validationError ? (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {`Slug: ${slug}`}
          </Text>
        ) : null}
        {formError ? (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.destructive }}>
            {formError}
          </Text>
        ) : null}
      </View>
    </SettingsSection>
  );
}

function failed() {
  toast.error("Couldn't update tab", { id: "app-tab-update" });
}

function CustomTabRow({ tab, takenSlugs }: { tab: Doc<"appTabs">; takenSlugs: ReadonlySet<string> }) {
  const theme = EVA_THEME[useScheme()];
  const update = useMutation(api.appTabs.update);
  const toggleEnabled = useMutation(api.appTabs.toggleEnabled);
  const remove = useMutation(api.appTabs.remove);
  const [nameError, setNameError] = useState<string | null>(null);
  const ownSlug = slugifyAppTabName(tab.name);

  const nameField = useDraftField(tab.name, (text) => {
    const name = text.trim();
    const error = name && name !== tab.name ? appTabNameError(name, takenSlugs, ownSlug) : null;
    setNameError(error);
    if (!name || name === tab.name || error) return;
    return update({ id: tab._id, name }).catch((failure: Error) => {
      failed();
      setNameError(failure.message || "Failed to update name");
    });
  });
  const save = (fields: { icon: string } | { port: number }) =>
    update({ id: tab._id, ...fields }).catch((failure: Error) => {
      failed();
      throw failure;
    });
  const iconField = useDraftField(tab.icon, (text) => {
    const icon = text.trim();
    if (icon && icon !== tab.icon) return save({ icon });
  });
  const portField = useDraftField(String(tab.port), (text) => {
    const port = parseAppTabPort(text);
    if (port !== null && port !== tab.port) return save({ port });
  });

  return (
    <View className="gap-2 px-4 py-3">
      <Input
        accessibilityLabel="Tab name"
        placeholder="Name"
        value={nameField.value}
        onChangeText={nameField.setDraft}
        onEndEditing={nameField.commit}
      />
      <View className="flex-row items-center gap-2">
        <View className="flex-1">
          <Input
            accessibilityLabel="Tab icon"
            placeholder="IconBolt"
            autoCapitalize="none"
            autoCorrect={false}
            value={iconField.value}
            onChangeText={iconField.setDraft}
            onEndEditing={iconField.commit}
            className="font-mono text-xs"
          />
        </View>
        <View className="w-24">
          <Input
            accessibilityLabel="Tab port"
            placeholder="Port"
            keyboardType="number-pad"
            value={portField.value}
            onChangeText={portField.setDraft}
            onEndEditing={portField.commit}
          />
        </View>
      </View>
      <View className="flex-row items-center justify-between">
        {nameError ? (
          <Text className="flex-1 font-instrument-sans text-xs" style={{ color: theme.destructive }}>
            {nameError}
          </Text>
        ) : (
          <Text className="flex-1 font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {`URL slug: ${ownSlug}`}
          </Text>
        )}
        <View className="flex-row items-center gap-1">
          <SettingsSwitch
            checked={tab.enabled}
            label={tab.enabled ? "Disable tab" : "Enable tab"}
            onCheckedChange={(enabled) => {
              toggleEnabled({ id: tab._id, enabled }).catch(failed);
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Delete tab"
            onPress={() =>
              remove({ id: tab._id }).catch(() => toast.error("Couldn't delete tab", { id: "app-tab-delete" }))
            }
            className="size-11 items-center justify-center active:opacity-70"
          >
            <IconTrash size={16} color={theme.destructive} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
