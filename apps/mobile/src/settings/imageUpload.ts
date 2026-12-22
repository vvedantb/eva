import type { Id } from "@eva/backend";
import { parseStorageId } from "@eva/shared/storageUpload";
import { File } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";
import * as ImagePicker from "expo-image-picker";

export async function pickAndUploadImage(uploadUrl: () => Promise<string>): Promise<Id<"_storage"> | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  const url = await uploadUrl();
  const response = await expoFetch(url, {
    method: "POST",
    headers: { "Content-Type": asset.mimeType ?? "application/octet-stream" },
    body: await new File(asset.uri).arrayBuffer(),
  });
  if (!response.ok) throw new Error(`Upload failed (${response.status})`);
  const storageId = parseStorageId(await response.text());
  if (!storageId) throw new Error("Invalid response from storage");
  return storageId;
}
