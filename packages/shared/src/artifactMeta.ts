import { z } from "zod";

const metaSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  mcpTools: z.array(z.string()).optional(),
});

export type ParsedArtifactMeta = {
  name: string;
  description: string;
  declaredTools: string[];
};

export function artifactManifestText(html: string): string | undefined {
  const match = /<script\b[^>]*\bid=["']cowork-artifact-meta["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  const text = match?.[1]?.trim();
  return text ? text : undefined;
}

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

export function artifactNameFromFile(fileName: string): string {
  return fileName.replace(/\.html?$/i, "");
}

export function bareArtifactTools(declaredTools: readonly string[]): string {
  return declaredTools.map((tool) => tool.split("__").pop() ?? tool).join(", ");
}
