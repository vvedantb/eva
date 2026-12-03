import { z } from "zod";

const metaSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  mcpTools: z.array(z.string()).optional(),
});

/** What an uploaded artifact's `cowork-artifact-meta` manifest pre-fills: its name, description and MCP tools. */
export type ParsedArtifactMeta = {
  name: string;
  description: string;
  declaredTools: string[];
};

/** The manifest's JSON text read out of an artifact's HTML (a `<script id="cowork-artifact-meta">`), or undefined. */
export function artifactManifestText(html: string): string | undefined {
  const match = /<script\b[^>]*\bid=["']cowork-artifact-meta["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  const text = match?.[1]?.trim();
  return text ? text : undefined;
}

/** The manifest's fields, with the file's name and empty fields when it is missing or not valid JSON. */
export function artifactMetaFromManifest(raw: string | undefined, fallbackName: string): ParsedArtifactMeta {
  const empty = { name: fallbackName, description: "", declaredTools: [] };
  if (!raw) return empty;
  try {
    const meta = metaSchema.parse(JSON.parse(raw));
    return { name: meta.name ?? fallbackName, description: meta.description ?? "", declaredTools: meta.mcpTools ?? [] };
  } catch {
    return empty;
  }
}

/** A file name without its `.html` / `.htm` extension: the artifact's name when the manifest has none. */
export function artifactNameFromFile(fileName: string): string {
  return fileName.replace(/\.html?$/i, "");
}

/** The declared tools as the upload dialog lists them: each tool's bare name. */
export function bareArtifactTools(declaredTools: readonly string[]): string {
  return declaredTools.map((tool) => tool.split("__").pop() ?? tool).join(", ");
}
