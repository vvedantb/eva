import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconLayoutDashboard, IconTrash, IconUpload } from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, ConfirmDialog, EmptyState, HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ChatArtifactCard } from "@/chat/cards/TurnOutputs";
import { ChatSourceBadge } from "@/docs/DocsSection";
import { useScheme } from "@/ui/theme";

/**
 * Settings → Artifacts, the web global Artifacts page: every artifact across
 * your teams (`artifacts.listAll`), each the chat's artifact card (preview,
 * fullscreen, open in browser) under its source chat's badge, with Delete
 * behind the web's confirm. The header's upload opens "Upload artifact".
 */
export default function ArtifactsScreen() {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const artifacts = useQuery(api.artifacts.listAll, {});
  const remove = useMutation(api.artifacts.remove);
  const [deleting, setDeleting] = useState<{ _id: Id<"artifacts">; name: string } | null>(null);

  const confirmDelete = () => {
    if (!deleting) return;
    const { _id } = deleting;
    setDeleting(null);
    remove({ id: _id }).then(
      () => toast.success("Artifact deleted", { id: "artifact-delete" }),
      () => toast.error("Couldn't delete artifact", { id: "artifact-delete" }),
    );
  };

  return (
    <View className="flex-1">
      <RouterStackPageHeader
        title="Artifacts"
        fallbackHref="/settings"
        headerRight={
          <HeaderIconButton label="Upload artifact" onPress={() => router.push("/settings/artifact-upload")}>
            <IconUpload size={18} color={theme.foreground} />
          </HeaderIconButton>
        }
      />
      {artifacts === undefined ? (
        <CenteredSpinner label="Loading artifacts" />
      ) : artifacts.length === 0 ? (
        <EmptyState
          icon={IconLayoutDashboard}
          title="No artifacts yet"
          description="Upload a Cowork artifact HTML file to host it here. It runs live against the Eva MCP read-only tools."
        />
      ) : (
        <ScreenContainer>
          <View className="gap-4">
            <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
              Hosted dashboards that read live data through the Eva connector. Artifacts created in a session, task, or project stay linked to that chat.
            </Text>
            {artifacts.map((artifact) => (
              <View key={artifact._id} className="gap-1.5">
                <View className="min-h-11 flex-row items-center justify-between gap-2">
                  {artifact.source ? <ChatSourceBadge source={artifact.source} /> : <View />}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${artifact.name}`}
                    onPress={() => setDeleting({ _id: artifact._id, name: artifact.name })}
                    className="h-11 w-11 items-center justify-center rounded-full active:opacity-70"
                  >
                    <IconTrash size={16} color={theme.mutedForeground} />
                  </Pressable>
                </View>
                <ChatArtifactCard artifact={artifact} />
              </View>
            ))}
          </View>
        </ScreenContainer>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`Delete "${deleting?.name ?? ""}"?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={confirmDelete}
      />
    </View>
  );
}
