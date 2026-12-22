import { record } from "@/lib/rum";
import { useAuth } from "@clerk/react";
import { rememberVisiblePreview, takePreview } from "./previewPrefetch";
import { previewRetryDelay } from "@/lib/utils/previewRetry";
import { useEffect, useRef } from "react";
import { shownSandboxPage, waitForSandboxPage } from "./sandboxPage";
import { useSandboxPage } from "./useSandboxPage";
import { useAction, useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id, SandboxOwner } from "@eva/backend";
import { useQueryState } from "nuqs";
import { previewPortParser } from "@/lib/search-params";
import { DEFAULT_PREVIEW_PORT } from "@eva/shared";
import { stripPreviewGrant } from "@/lib/utils/previewGrant";
import {
  dropPreviewGroup,
  getPreviewMeta,
  setPreviewMeta,
} from "./previewIframeHost";

interface PreviewInfo {
  url: string;
  port: number;
}

interface ShownPreview {
  info: PreviewInfo;
  targetUnlessReloading: string | null;
  epoch: number;
}

export interface SandboxPreviewApi {
  previewInfo: PreviewInfo | null;
  isLoading: boolean;
  error: string | null;
  iframeKey: number;
  reloadPreview: () => Promise<void>;
  effectivePort: number;
  setPort: (next: number) => Promise<void>;
}

interface UseSandboxPreviewArgs {
  owner: SandboxOwner;
  sandboxId: string | undefined;
  isActive: boolean;
  isRouteActive?: boolean;
  previewOpen: boolean;
  repoId: Id<"githubRepos">;
  devPort?: number;
}

function clearLegacyPreviewUrlCache(): void {
  const keys: string[] = [];
  for (let i = 0; i < sessionStorage.length; i += 1) {
    const key = sessionStorage.key(i);
    if (key?.startsWith("eva:") && key.includes(":nav-sync-")) {
      keys.push(key);
    }
  }

  for (const key of keys) {
    sessionStorage.removeItem(key);
  }
}

export function useSandboxPreview({
  owner,
  sandboxId,
  isActive,
  isRouteActive = true,
  previewOpen,
  repoId,
  devPort,
}: UseSandboxPreviewArgs): SandboxPreviewApi {
  const { sessionId } = useAuth();
  const [linkPort, setLinkPort] = useQueryState("port", previewPortParser);
  const setPreviewPort = useMutation(api.sandboxPanes.setPreviewPort);
  const effectivePort = linkPort ?? devPort ?? DEFAULT_PREVIEW_PORT;
  const configKey = `${sandboxId ?? ""}:${effectivePort}`;

  const seed = sandboxId !== undefined ? getPreviewMeta(configKey) : undefined;
  const { state, dispatch, begin, cancel, shown } = useSandboxPage<ShownPreview>(
    seed
      ? { info: seed.previewInfo, targetUnlessReloading: seed.strippedTarget, epoch: seed.epoch }
      : null,
  );
  const epochRef = useRef(seed?.epoch ?? 0);

  const setPort = async (next: number) => {
    await setPreviewPort({ owner, port: next });
  };

  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (linkPort === null || !isRouteActive) return;
    void setPreviewPort({ owner, port: linkPort })
      .catch(() => undefined)
      .then(() => setLinkPort(null));
  }, [linkPort, isRouteActive]);
  /* eslint-enable no-effect/no-event-handler */

  const getPreviewUrl = useAction(api.sandbox.getPreviewUrl);
  const prevConfigKeyRef = useRef(configKey);

  const shownPreview = shownSandboxPage(state);
  const previewInfo = shownPreview?.info ?? null;

  useEffect(() => {
    clearLegacyPreviewUrlCache();
  }, []);

  useEffect(() => {
    if (
      !isRouteActive ||
      !previewOpen ||
      !isActive ||
      !sandboxId ||
      !previewInfo ||
      previewInfo.port !== effectivePort
    )
      return;
    const remember = () =>
      rememberVisiblePreview(
        { sandboxId, repoId, port: effectivePort },
        previewInfo.url,
      );
    window.addEventListener("pagehide", remember);
    return () => window.removeEventListener("pagehide", remember);
  }, [
    isRouteActive,
    previewOpen,
    isActive,
    sandboxId,
    previewInfo,
    repoId,
    effectivePort,
  ]);

  const loadPreview = async () => {
    if (!sandboxId || !isActive) return;
    const signal = begin();
    const startedAt = performance.now();
    dispatch({ type: "check" });
    let prepared =
      sessionId && !shown()?.targetUnlessReloading
        ? takePreview(sessionId, { sandboxId, repoId, port: effectivePort })
        : null;
    const wait = await waitForSandboxPage({
      signal,
      retryDelay: previewRetryDelay,
      onWaiting: () => dispatch({ type: "waiting" }),
      check: async () => {
        const early = await prepared;
        prepared = null;
        return (
          early ??
          (await getPreviewUrl({
            sandboxId,
            port: effectivePort,
            checkReady: true,
            navigationSync: true,
            repoId,
          }))
        );
      },
    });
    if (wait.kind === "failed") {
      dispatch({
        type: "failed",
        message: wait.error?.message ?? "Failed to load preview",
      });
    }
    if (wait.kind !== "ready") return;
    if (wait.misses > 0) {
      record("previewDevReady", performance.now() - startedAt);
    }
    const info = wait.result;
    const target = stripPreviewGrant(info.url);
    const current = shown();
    if (current?.targetUnlessReloading === target) {
      dispatch({ type: "ready", page: current });
      return;
    }
    epochRef.current += 1;
    const epoch = epochRef.current;
    dispatch({ type: "ready", page: { info, targetUnlessReloading: target, epoch } });
    setPreviewMeta(configKey, {
      previewInfo: info,
      strippedTarget: target,
      epoch,
    });
  };

  const reloadPreview = async () => {
    const current = shown();
    dispatch({ type: "reload", stale: current && { ...current, targetUnlessReloading: null } });
    await loadPreview();
  };

  /* eslint-disable no-effect/no-adjust-state-on-prop-change */
  useEffect(() => {
    if (!isRouteActive || (isActive && !previewOpen)) return;

    const configChanged = prevConfigKeyRef.current !== configKey;
    prevConfigKeyRef.current = configKey;

    if (!isActive) {
      dispatch({ type: "reset" });
      if (sandboxId !== undefined) {
        dropPreviewGroup(sandboxId);
      }
      return;
    }
    if (!sandboxId) return;

    if (configChanged) dispatch({ type: "reset" });
    void loadPreview();
    return cancel;
  }, [isRouteActive, previewOpen, isActive, sandboxId, configKey]);
  /* eslint-enable no-effect/no-adjust-state-on-prop-change */

  return {
    previewInfo,
    isLoading: state.status === "loading",
    error: state.status === "failed" ? state.message : null,
    iframeKey: shownPreview?.epoch ?? 0,
    reloadPreview,
    effectivePort,
    setPort,
  };
}
