import { ENTITY_SECTION, repoBasePath } from "@eva/shared";
import { requiredEnvUrl } from "@vvedantb/server";

export function getEvaBaseUrl(): string {
  return requiredEnvUrl("WEB_APP_URL");
}

export function tryGetEvaBaseUrl(): string | null {
  const url = process.env.WEB_APP_URL;
  return url ? url.replace(/\/$/, "") : null;
}

function repoUrl(owner: string, name: string, rootDirectory?: string): string {
  return `${getEvaBaseUrl()}${repoBasePath({ owner, name, rootDirectory })}`;
}

export function buildEvaTaskUrl(
  repoOwner: string,
  repoName: string,
  sessionId: string,
  projectId?: string,
  rootDirectory?: string,
): string {
  const base = repoUrl(repoOwner, repoName, rootDirectory);
  if (projectId) return `${base}/${ENTITY_SECTION.project}/${projectId}`;
  return `${base}/${ENTITY_SECTION.task}/${sessionId}`;
}

export function buildEvaSessionUrl(
  repoOwner: string,
  repoName: string,
  sessionId: string,
  rootDirectory?: string,
): string {
  return `${repoUrl(repoOwner, repoName, rootDirectory)}/${ENTITY_SECTION.session}/${sessionId}`;
}

export function buildEvaProjectUrl(
  repoOwner: string,
  repoName: string,
  projectId: string,
  rootDirectory?: string,
): string {
  return `${repoUrl(repoOwner, repoName, rootDirectory)}/${ENTITY_SECTION.project}/${projectId}`;
}

export function buildEvaDocUrl(
  repoOwner: string,
  repoName: string,
  docNumId: number,
  docTab:
    | "content"
    | "html"
    | "description"
    | "requirements"
    | "user-flows" = "content",
  rootDirectory?: string,
): string {
  return `${repoUrl(repoOwner, repoName, rootDirectory)}/documents/${docNumId}/${docTab}`;
}

export function buildEvaArenaUrl(
  repoOwner: string,
  repoName: string,
  docNumId: number,
  arenaTab: "code" | "browser",
  rootDirectory?: string,
): string {
  return `${repoUrl(repoOwner, repoName, rootDirectory)}/testing-arena/${docNumId}/${arenaTab}`;
}

export function buildEvaAutomationUrl(
  repoOwner: string,
  repoName: string,
  automationNumId: number,
  automationTab: "latest" | "run-history" | "settings",
  rootDirectory?: string,
): string {
  return `${repoUrl(repoOwner, repoName, rootDirectory)}/automations/${automationNumId}/${automationTab}`;
}

export function buildEvaReviewUrl(
  repoOwner: string,
  repoName: string,
  prNumber: number,
  reviewTab: "overview" | "recap" | "diff" = "recap",
  rootDirectory?: string,
): string {
  return `${repoUrl(repoOwner, repoName, rootDirectory)}/reviews/${prNumber}/${reviewTab}`;
}
