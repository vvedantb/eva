import { api, type Id } from "@eva/backend";
import { artifactManifestText, artifactMetaFromManifest, artifactNameFromFile, bareArtifactTools } from "@eva/shared/artifactMeta";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { parseStorageId } from "@eva/shared/storageUpload";
import { IconFileUpload } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsField } from "@vvedantb/native-ui/layout";
import { Input, SheetRow, Textarea } from "@vvedantb/native-ui/primitives";
import { useMutation, useQuery } from "convex/react";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * The web "Upload artifact" dialog as a screen: choose the artifact's HTML
 * file (its `cowork-artifact-meta` manifest pre-fills Name, Description and
 * the declared tools), pick the team it is bound to, then Upload
 * (`artifacts.generateUploadUrl`, then `artifacts.create`), with the web's
 * errors. Back is Cancel.
 */
export default function ArtifactUploadScreen() {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const teams = useQuery(api.teams.list, {}) ?? [];
  const generateUploadUrl = useMutation(api.artifacts.generateUploadUrl);
  const create = useMutation(api.artifacts.create);
  const [fileName, setFileName] = useState<string | null>(null);
  const [html, setHtml] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [declaredTools, setDeclaredTools] = useState<string[]>([]);
  const [teamId, setTeamId] = useState<Id<"teams"> | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chooseFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: ["text/html", "*/*"], copyToCacheDirectory: true });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;
    const text = asset.file ? await asset.file.text() : await new File(asset.uri).text();
    const meta = artifactMetaFromManifest(artifactManifestText(text), artifactNameFromFile(asset.name));
    setFileName(asset.name);
    setHtml(text);
    setName(meta.name);
    setDescription(meta.description);
    setDeclaredTools(meta.declaredTools);
  };

  const upload = async () => {
    setError(null);
    if (!teamId) {
      setError("Choose a team.");
      return;
    }
    if (!html) {
      setError("Choose an artifact HTML file.");
      return;
    }
    if (!name.trim()) {
      setError("Give the artifact a name.");
      return;
    }
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl({});
      const response = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "text/html" }, body: html });
      const storageId = parseStorageId(await response.text());
      if (!response.ok || !storageId) {
        setError("Upload failed.");
        setUploading(false);
        return;
      }
      await create({
        name: name.trim(),
        description: description.trim() || undefined,
        boundTeamId: teamId,
        declaredTools,
        htmlStorageId: storageId,
      });
      setUploading(false);
      router.back();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setUploading(false);
    }
  };

  const tools = bareArtifactTools(declaredTools);
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Upload artifact" fallbackHref="/settings/artifacts" />
      <ScreenContainer>
        <View className="gap-5">
          <SettingsField label="Artifact HTML">
            <View className="gap-1.5">
              <Button variant="outline" leftIcon={<IconFileUpload size={16} color={theme.foreground} />} onPress={() => void chooseFile()}>
                Choose a file
              </Button>
              {fileName ? (
                <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                  {fileName}
                </Text>
              ) : null}
            </View>
          </SettingsField>
          <SettingsField label="Name">
            <Input accessibilityLabel="Name" value={name} onChangeText={setName} placeholder="Artifact name" />
          </SettingsField>
          <SettingsField label="Description">
            <Textarea accessibilityLabel="Description" value={description} onChangeText={setDescription} placeholder="What this artifact shows" />
          </SettingsField>
          <SettingsField label="Team">
            <View className="overflow-hidden rounded-2xl" style={{ backgroundColor: theme.card }}>
              {teams.map((team) => (
                <SheetRow key={team._id} title={team.displayName} active={team._id === teamId} onPress={() => setTeamId(team._id)} />
              ))}
            </View>
          </SettingsField>
          {tools ? (
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              {`Declares tools: ${tools}`}
            </Text>
          ) : null}
          {error ? (
            <Text className="font-instrument-sans text-sm" style={{ color: theme.destructive }}>
              {error}
            </Text>
          ) : null}
          <Button disabled={uploading || !html} loading={uploading} onPress={() => void upload()}>
            {uploading ? "Uploading..." : "Upload"}
          </Button>
        </View>
      </ScreenContainer>
    </View>
  );
}
