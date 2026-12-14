import { api, type Id } from "@eva/backend";
import { PRD_UPLOAD_EXTENSIONS, prdTitleFromContent, prdTitleFromFileName } from "@eva/shared/docAuthoring";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconUpload } from "@tabler/icons-react-native";
import { goBackOrReplace } from "@vvedantb/native-ui/expo-router";
import { StackPageHeader } from "@vvedantb/native-ui/layout";
import { Button, CenteredSpinner, EmptyState, KeyboardAvoidingView, Textarea } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRepoParam } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";

/**
 * A new document, as the web Documents "New Document" dialog on a phone: a
 * full screen with the title ("e.g., User Authentication PRD") and Create
 * Document, or "Upload PRD instead": pick a .md or .txt file, or paste the PRD
 * and "Upload from paste". Every path calls the web's `docs.create` for the
 * repo (`?repo=`, else the remembered one), then the new document replaces
 * this screen, so Back does not return to the spent form.
 */
export default function NewDocScreen() {
  const router = useRouter();
  const { repos, repo } = useRepoParam();
  const leave = () => goBackOrReplace(router, "/projects?section=docs");
  if (repos === undefined) {
    return (
      <Screen onBack={leave}>
        <CenteredSpinner label="Loading repos" />
      </Screen>
    );
  }
  if (!repo) {
    return (
      <Screen onBack={leave}>
        <EmptyState title="No repos" description="Connect a repo on the web. It shows up here." />
      </Screen>
    );
  }
  return <NewDocForm repoId={repo._id} onLeave={leave} />;
}

function NewDocForm({ repoId, onLeave }: { repoId: Id<"githubRepos">; onLeave: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = EVA_THEME[useScheme()];
  const create = useMutation(api.docs.create);
  const [mode, setMode] = useState<"title" | "upload">("title");
  const [title, setTitle] = useState("");
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);

  const createDoc = async (docTitle: string, content: string) => {
    setBusy(true);
    const docId = await create({ repoId, title: docTitle, content }).catch(() => null);
    setBusy(false);
    if (!docId) {
      toast.error("Couldn't create the document.", { id: "doc-create" });
      return;
    }
    toast.success("Document created", { id: "doc-create" });
    router.replace({ pathname: "/doc/[docId]", params: { docId, repo: repoId } });
  };

  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
    const file = result.canceled ? undefined : result.assets[0];
    if (!file) return;
    const readable = PRD_UPLOAD_EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension));
    const content = readable ? await new File(file.uri).text().catch(() => null) : null;
    if (content === null) {
      toast.error("Couldn't read that file. Pick a plain text file.", { id: "doc-upload" });
      return;
    }
    await createDoc(prdTitleFromFileName(file.name), content);
  };

  return (
    <Screen onBack={onLeave}>
      <KeyboardAvoidingView style={{ flex: 1 }}>
        <ScrollView className="flex-1" keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingHorizontal: 16, paddingBottom: 16 }}>
          {mode === "title" ? (
            <>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="e.g., User Authentication PRD"
                placeholderTextColor={theme.mutedForeground}
                accessibilityLabel="Document title"
                autoFocus
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (title.trim()) void createDoc(title.trim(), "");
                }}
                className="font-instrument-sans rounded-xl border px-3 py-3 text-base"
                style={{ color: theme.foreground, borderColor: theme.border }}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => setMode("upload")}
                className="min-h-11 flex-row items-center gap-2 rounded-xl border px-3 active:opacity-70"
                style={{ borderColor: theme.border, backgroundColor: theme.secondary }}
              >
                <IconUpload size={14} color={theme.mutedForeground} />
                <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
                  Upload PRD instead
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <View className="gap-1 rounded-xl p-3" style={{ backgroundColor: theme.secondary }}>
                <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                  Upload a file
                </Text>
                <Text className="font-instrument-sans mb-2 text-sm" style={{ color: theme.mutedForeground }}>
                  Supported formats: {PRD_UPLOAD_EXTENSIONS.join(", ")}
                </Text>
                <Button variant="secondary" fullWidth={false} disabled={busy} leftIcon={<IconUpload size={14} color={theme.foreground} />} onPress={() => void pickFile()}>
                  Choose a file
                </Button>
              </View>
              <View className="gap-1.5">
                <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                  Paste PRD content
                </Text>
                <Textarea accessibilityLabel="Paste PRD content" value={pasted} onChangeText={setPasted} placeholder="Paste your PRD here..." className="min-h-48" />
              </View>
            </>
          )}
        </ScrollView>
        <View className="flex-row gap-2 px-4 pt-2" style={{ paddingBottom: insets.bottom + 12 }}>
          <View className="min-w-0 flex-1">
            <Button
              variant="secondary"
              disabled={busy}
              onPress={() => {
                if (mode === "upload") {
                  setMode("title");
                  setPasted("");
                } else onLeave();
              }}
            >
              {mode === "upload" ? "Back" : "Cancel"}
            </Button>
          </View>
          <View className="min-w-0 flex-1">
            {mode === "upload" ? (
              <Button loading={busy} disabled={busy || pasted.trim().length === 0} onPress={() => void createDoc(prdTitleFromContent(pasted.trim()), pasted.trim())}>
                Upload from paste
              </Button>
            ) : (
              <Button loading={busy} disabled={busy || !title.trim()} onPress={() => void createDoc(title.trim(), "")}>
                Create Document
              </Button>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Screen({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return (
    <View className="flex-1">
      <StackPageHeader title="New Document" onBack={onBack} />
      {children}
    </View>
  );
}
