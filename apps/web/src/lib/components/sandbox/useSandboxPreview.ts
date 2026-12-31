import { record } from "@/lib/rum";
import { mutationError } from "@/lib/utils/mutationToast";
import { useAuth } from "@clerk/react";
import { rememberVisiblePreview, takePreview } from "./previewPrefetch";
import { previewRetryDelay } from "@/lib/utils/previewRetry";
import { useEffect, useRef, useState } from "react";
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

export interface SandboxPreviewApi {
  previewInfo: PreviewInfo | null;
  isLoading: boolean;
  error: string | null;
  iframeKey: number;
  fetchPreview: () => Promise<void>;
  reloadPreview: () => Promise<void>;
  restartProxy: () => Promise<void>;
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
  const [previewInfo, setPreviewInfo] = useState<PreviewInfo | null>(
    seed?.previewInfo ?? null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [iframeKey, setIframeKey] = useState(seed?.epoch ?? 0);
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
  const stopPreviewProxy = useAction(api.sandbox.stopPreviewProxy);
  const pollingStarted = useRef(0);
  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const generationRef = useRef(0);
  const loadedUrlRef = useRef<string | null>(seed?.strippedTarget ?? null);
  const prevConfigKeyRef = useRef(configKey);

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

  const stopPolling = () => {
    if (pollingRef.current) {
      clearTimeout(pollingRef.current);
      pollingRef.current = null;
    }
  };

  const pollPreview = async (misses: number, generation: number) => {
    if (generation !== generationRef.current) return;
    if (!misses) pollingStarted.current = performance.now();
    if (!sandboxId || !isActive) return;
    if (loadedUrlRef.current === null) {
      setIsLoading(true);
    }
    setError(null);
    stopPolling();
    let prepared: ReturnType<typeof takePreview> = null;
    if (sessionId && !misses && !loadedUrlRef.current) {
      prepared = takePreview(sessionId, {
        sandboxId,
        repoId,
        port: effectivePort,
      });
    }
    try {
      let data = null;
      if (prepared) data = await prepared;
      if (generation !== generationRef.current) return;
      if (!data) {
        data = await getPreviewUrl({
          sandboxId,
          port: effectivePort,
          checkReady: true,
          navigationSync: true,
          repoId,
        });
      }
      if (generation !== generationRef.current) return;
      if (data.ready) {
        if (generation !== generationRef.current) return;
        if (misses) record("previewDevReady", performance.now() - pollingStarted.current);
        const target = stripPreviewGrant(data.url);
        if (loadedUrlRef.current !== target) {
          loadedUrlRef.current = target;
          const nextEpoch = epochRef.current + 1;
          epochRef.current = nextEpoch;
          setPreviewInfo(data);
          setIframeKey(nextEpoch);
          setPreviewMeta(configKey, {
            previewInfo: data,
            strippedTarget: target,
            epoch: nextEpoch,
          });
        }
        setIsLoading(false);
      } else {
        setIsLoading(true);
        pollingRef.current = setTimeout(() => {
          void pollPreview(misses + 1, generation);
        }, previewRetryDelay(misses));
      }
    } catch (err) {
      if (generation !== generationRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load preview");
      setIsLoading(false);
    }
  };

  const fetchPreview = async () => {
    generationRef.current += 1;
    await pollPreview(0, generationRef.current);
  };

  const reloadPreview = async () => {
    loadedUrlRef.current = null;
    await fetchPreview();
  };

  const restartProxy = async () => {
    if (!sandboxId || !isActive) return;
    const generation = ++generationRef.current;
    stopPolling();
    setIsLoading(true);
    const target = { sandboxId, repoId, port: effectivePort };
    try {
      await stopPreviewProxy(target);
    } catch {
      mutationError("Couldn't restart the preview proxy", "preview-proxy-restart");
      if (generation === generationRef.current) setIsLoading(false);
      return;
    }
    if (generation !== generationRef.current) return;
    const discardUrlOfStoppedProxy = takePreview;
    if (sessionId) void discardUrlOfStoppedProxy(sessionId, target);
    await reloadPreview();
  };

  /* eslint-disable no-effect/no-adjust-state-on-prop-change */
  useEffect(() => {
    if (!isRouteActive || (isActive && !previewOpen)) {
      generationRef.current++;
      stopPolling();
      return stopPolling;
    }

    const configChanged = prevConfigKeyRef.current !== configKey;
    prevConfigKeyRef.current = configKey;
    generationRef.current++;

    if (!isActive) {
      loadedUrlRef.current = null;
      setPreviewInfo(null);
      setIsLoading(false);
      if (sandboxId !== undefined) {
        dropPreviewGroup(sandboxId);
      }
      return stopPolling;
    }
    if (!sandboxId) {
      return stopPolling;
    }

    if (configChanged) {
      loadedUrlRef.current = null;
      setPreviewInfo(null);
    }
    void fetchPreview();
    return stopPolling;
  }, [isRouteActive, previewOpen, isActive, sandboxId, configKey]);
  /* eslint-enable no-effect/no-adjust-state-on-prop-change */

  return {
    previewInfo,
    isLoading,
    error,
    iframeKey,
    fetchPreview,
    reloadPreview,
    restartProxy,
    effectivePort,
    setPort,
  };
}
