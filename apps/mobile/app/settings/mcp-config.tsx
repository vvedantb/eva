import { api, type Doc } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconPencil, IconPlug } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import {
  Badge,
  CenteredSpinner,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Textarea,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import { useState } from "react";
import { Text, View } from "react-native";
import { RepoConnectionsSection } from "@/settings/RepoConnectionsSection";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";

type Repo = Doc<"githubRepos">;

/**
 * An app's Settings → MCP Config, as the web page: the root prompt shared
 * into MCP context (Edit opens it in a sheet with Save), the app's
 * connections, and the repo's MCP servers from `.eva/mcp.json`, each with its
 * kind and target.
 */
export default function McpConfigSettingsScreen() {
  const { repos, repo, setRepo } = useRepoParam();
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="MCP Config" fallbackHref="/settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading apps" />
      ) : !repo ? (
        <SettingsEmptyState icon={IconPlug} title="No repos" />
      ) : (
        <ScreenContainer>
          <View className="gap-8">
            <RepoPicker repos={repos} value={repo} onChange={setRepo} />
            <McpConfig key={repo._id} repo={repo} />
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function McpConfig({ repo }: { repo: Repo }) {
  const theme = EVA_THEME[useScheme()];
  const [editing, setEditing] = useState(false);
  const prompt = repo.mcpRootPrompt ?? "";
  const servers = repo.evaConfig?.mcpServers ?? [];
  return (
    <>
      <SettingsSection
        title="Root prompt"
        action={
          <Button size="sm" variant="ghost" fullWidth={false} leftIcon={<IconPencil size={14} color={theme.foreground} />} onPress={() => setEditing(true)}>
            Edit
          </Button>
        }
      >
        {prompt ? (
          <View className="rounded-lg border p-3" style={{ borderColor: theme.border, backgroundColor: theme.secondary }}>
            <Text selectable className="font-mono text-xs leading-relaxed" style={{ color: theme.foreground }}>
              {prompt}
            </Text>
          </View>
        ) : (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            No root prompt configured. Select Edit to add one.
          </Text>
        )}
      </SettingsSection>
      <RepoConnectionsSection repoId={repo._id} />
      <SettingsSection title="Repo MCP servers (.eva/mcp.json)" bodyVariant="list">
        {servers.length > 0 ? (
          servers.map((server) => (
            <View key={server.name} className="gap-1.5 px-4 py-3">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                  {server.name}
                </Text>
                <Badge variant="secondary" textClassName="text-xs">
                  {server.kind}
                </Badge>
              </View>
              <Text selectable className="font-mono text-xs" style={{ color: theme.mutedForeground }}>
                {server.target}
              </Text>
            </View>
          ))
        ) : (
          <SettingsEmptyState
            icon={IconPlug}
            title="No repo MCP servers"
            description="Add servers to .eva/mcp.json on the default branch to give agents more tools."
          />
        )}
      </SettingsSection>
      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent>{editing ? <EditRootPrompt repo={repo} onDone={() => setEditing(false)} /> : null}</SheetContent>
      </Sheet>
    </>
  );
}

function EditRootPrompt({ repo, onDone }: { repo: Repo; onDone: () => void }) {
  const updateMcpRootPrompt = useMutation(api.githubRepos.updateMcpRootPrompt);
  const saved = repo.mcpRootPrompt ?? "";
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const save = () => {
    setSaving(true);
    updateMcpRootPrompt({ repoId: repo._id, mcpRootPrompt: draft.trim() || undefined }).then(
      () => {
        toast.success("Root prompt saved", { id: "mcp-root-prompt-save" });
        onDone();
      },
      () => {
        toast.error("Couldn't save root prompt", { id: "mcp-root-prompt-save" });
        setSaving(false);
      },
    );
  };
  return (
    <>
      <SheetHeader>
        <SheetTitle>Edit root prompt</SheetTitle>
        <SheetDescription>Shared instructions injected into MCP context.</SheetDescription>
      </SheetHeader>
      <SheetBody>
        <Textarea
          accessibilityLabel="Root prompt"
          placeholder="Describe your repo's data topology, table relationships, or any context the MCP server should know..."
          value={draft}
          onChangeText={setDraft}
          className="min-h-64 font-mono text-xs"
        />
      </SheetBody>
      <SheetFooter>
        <Button variant="ghost" disabled={saving} onPress={onDone}>
          Cancel
        </Button>
        <Button loading={saving} disabled={draft === saved || saving} onPress={save}>
          Save
        </Button>
      </SheetFooter>
    </>
  );
}
