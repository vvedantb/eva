import { artifactMetaFromManifest, type ParsedArtifactMeta } from "@eva/shared/artifactMeta";

export type { ParsedArtifactMeta } from "@eva/shared/artifactMeta";

export function parseArtifactMeta(
  html: string,
  fallbackName: string,
): ParsedArtifactMeta {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const raw = doc.getElementById("cowork-artifact-meta")?.textContent?.trim();
  return artifactMetaFromManifest(raw, fallbackName);
}

export { parseStorageId } from "@eva/shared/storageUpload";
