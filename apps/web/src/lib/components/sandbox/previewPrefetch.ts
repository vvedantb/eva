import { SANDBOX_PREVIEW_ORIGIN } from "@eva/shared/sandboxPreviewHosts";
import { z } from "zod";
import type { Id } from "@eva/backend";
import { preconnect } from "@/lib/utils/previewConnection";

const key = "eva:reload-preview";
const hint = z.object({
  pathname: z.string(),
  origin: z.string().regex(SANDBOX_PREVIEW_ORIGIN),
  at: z.number(),
  sandboxId: z.string().min(1),
  repoId: z.custom<Id<"githubRepos">>((value) => typeof value === "string" && value.length > 0),
  port: z.number().int().min(1).max(65535),
});

export type PreviewTarget = {
  sandboxId: string;
  repoId: Id<"githubRepos">;
  port: number;
};
type Result = { ready: boolean; url: string; port: number };
type Load = (
  args: PreviewTarget & {
    checkReady: true;
    navigationSync: true;
    warmOnly: true;
  },
) => Promise<Result>;

let pending:
  | { identity: string; expires: number; result: Promise<Result | null> }
  | undefined;

function identity(session: string, target: PreviewTarget) {
  return JSON.stringify([
    session,
    target.repoId,
    target.sandboxId,
    target.port,
  ]);
}

export function preparePreview(
  session: string,
  target: PreviewTarget,
  load: Load,
) {
  const id = identity(session, target);
  if (pending?.identity === id && pending.expires > Date.now()) return;
  const result = load({
    ...target,
    checkReady: true,
    navigationSync: true,
    warmOnly: true,
  })
    .then((data) => {
      if (!data.ready || !data.url) return null;
      if (typeof document !== "undefined") preconnect(new URL(data.url).origin);
      return data;
    })
    .catch(() => null);
  const entry = { identity: id, expires: Date.now() + 8000, result };
  pending = entry;
  setTimeout(() => {
    if (pending === entry) pending = undefined;
  }, 8000);
}

export function takePreview(session: string, target: PreviewTarget) {
  if (
    !pending ||
    pending.identity !== identity(session, target) ||
    pending.expires <= Date.now()
  )
    return null;
  const { result } = pending;
  pending = undefined;
  return result;
}

export function reloadHintFor(
  target: PreviewTarget,
  url: string,
  pathname: string,
) {
  return JSON.stringify({
    repoId: target.repoId,
    sandboxId: target.sandboxId,
    port: target.port,
    origin: new URL(url).origin,
    pathname,
    at: Date.now(),
  });
}

export function rememberVisiblePreview(target: PreviewTarget, url: string) {
  try {
    sessionStorage.setItem(key, reloadHintFor(target, url, location.pathname));
  } catch {}
}

export function parseReloadHint(raw: string, pathname: string) {
  const data = hint.parse(JSON.parse(raw));
  if (data.pathname !== pathname || Math.abs(Date.now() - data.at) > 30000)
    return;
  return data;
}

function readReloadHint() {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const navigation = performance.getEntriesByType("navigation")[0];
    if (
      !raw ||
      !(navigation instanceof PerformanceNavigationTiming) ||
      navigation.type !== "reload"
    )
      return;
    const data = parseReloadHint(raw, location.pathname);
    if (!data) return;
    preconnect(data.origin);
    return {
      repoId: data.repoId,
      sandboxId: data.sandboxId,
      port: data.port,
    };
  } catch {}
}

let reloadHint = readReloadHint();

export function restorePreview(session: string, load: Load) {
  const target = reloadHint;
  reloadHint = undefined;
  if (target) preparePreview(session, target, load);
}
