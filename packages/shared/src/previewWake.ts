import { z } from "zod";

export type SandboxIdlePauseMode = "off" | "on";

export const PREVIEW_WAKE_KINDS = [
  "session",
  "task",
  "project",
  "project-preview",
] as const;
export type PreviewWakeKind = (typeof PREVIEW_WAKE_KINDS)[number];

export interface PreviewWakeParams {
  kind: PreviewWakeKind;
  id: string;
  port?: number;
  path?: string;
}

export const previewWakeSearchSchema = z.object({
  port: z.coerce.number().int().positive().optional(),
  path: z.string().optional(),
});

/** A chat's preview link. A project chat shows the project preview, never the coordinator's own sandbox. */
export function chatPreviewWakeKind(
  kind: "session" | "project",
): PreviewWakeKind {
  return kind === "project" ? "project-preview" : kind;
}

export function previewWakePath(params: PreviewWakeParams): string {
  const search = new URLSearchParams();
  if (params.port !== undefined) search.set("port", String(params.port));
  const path = params.path?.trim();
  if (path && path !== "/") search.set("path", path);
  const query = search.toString();
  return `/p/${params.kind}/${encodeURIComponent(params.id)}${query ? `?${query}` : ""}`;
}

export function previewWakeUrl(
  evaOrigin: string,
  params: PreviewWakeParams,
): string {
  return `${evaOrigin}${previewWakePath(params)}`;
}
