import type { PublishedPreviewViewport } from "@/lib/contexts/PreviewViewportContext";

export function formatPreviewViewportPrompt(
  viewport: PublishedPreviewViewport,
): string {
  const device = viewport.label ? ` (${viewport.label})` : "";
  return `<preview_viewport>\nThe user views the app preview in a frame of ${viewport.width}×${viewport.height} CSS px${device}.\n</preview_viewport>`;
}

export function appendPreviewViewportToPrompt(
  prompt: string,
  viewport: PublishedPreviewViewport | null,
): string {
  const trimmed = prompt.trim();
  if (!viewport || trimmed.length === 0) return prompt;
  return `${trimmed}\n\n${formatPreviewViewportPrompt(viewport)}`;
}
