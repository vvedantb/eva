import { useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { Spinner, Button } from "@vvedantb/ui";
import {
  IconRefresh,
  IconMaximize,
  IconExternalLink,
} from "@tabler/icons-react";
import { ensureHttps } from "@/lib/utils/ensureHttps";
import { stripPreviewGrant } from "@/lib/utils/previewGrant";
import {
  SandboxAsleepState,
  type SandboxWake,
} from "@/lib/components/sandbox/SandboxAsleepState";

type PanelState = "loading" | "running" | "error";

interface CustomTabPanelProps {
  name: string;
  port: number;
  sandboxId: string | undefined;
  isActive: boolean;
  isForeground?: boolean;
  previewPort: number;
  repoId: Id<"githubRepos">;
  externalHref?: string;
  wake?: SandboxWake;
}

const MAX_ATTEMPTS = 40;

export function CustomTabPanel({
  name,
  port,
  sandboxId,
  isActive,
  isForeground = true,
  previewPort,
  repoId,
  externalHref,
  wake,
}: CustomTabPanelProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<PanelState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [iframeKey, setIframeKey] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const attempts = useRef(0);
  const generation = useRef(0);
  const foregroundRef = useRef(isForeground);
  useEffect(() => {
    foregroundRef.current = isForeground;
  }, [isForeground]);

  const getPreviewUrl = useAction(api.sandbox.getPreviewUrl);

  const stopPolling = () => {
    clearTimeout(pollTimer.current);
    pollTimer.current = undefined;
  };

  /* eslint-disable no-effect/no-adjust-state-on-prop-change */
  useEffect(() => {
    generation.current += 1;
    stopPolling();
    attempts.current = 0;
    setUrl(null);
    setError(null);
    setState("loading");
    return stopPolling;
  }, [isActive, sandboxId, port, previewPort, retryNonce]);
  /* eslint-enable no-effect/no-adjust-state-on-prop-change */
  useEffect(() => {
    stopPolling();
    if (!isActive || !sandboxId || !isForeground) {
      return stopPolling;
    }
    if (url !== null && state === "running") {
      return stopPolling;
    }
    if (state === "error") {
      return stopPolling;
    }

    const gen = generation.current;

    const fetchUrl = async () => {
      if (!foregroundRef.current) return;
      try {
        const data = await getPreviewUrl({
          sandboxId,
          port: previewPort,
          customTabPort: port,
          checkReady: true,
          repoId,
        });
        if (gen !== generation.current) return;
        if (!foregroundRef.current) return;
        if (data.ready) {
          if (gen !== generation.current) return;
          setUrl(data.url);
          setState("running");
          setIframeKey((k) => k + 1);
          return;
        }
        attempts.current += 1;
        if (attempts.current >= MAX_ATTEMPTS) {
          setError(`${name} did not become reachable on port ${port}.`);
          setState("error");
          return;
        }
        pollTimer.current = setTimeout(() => {
          void fetchUrl();
        }, 3000);
      } catch (err) {
        if (gen !== generation.current) return;
        setError(
          err instanceof Error ? err.message : `Failed to load ${name}.`,
        );
        setState("error");
      }
    };

    void fetchUrl();
    return stopPolling;
  }, [
    isActive,
    sandboxId,
    port,
    previewPort,
    isForeground,
    url,
    state,
    name,
    repoId,
    getPreviewUrl,
    retryNonce,
  ]);

  const retry = () => {
    setRetryNonce((n) => n + 1);
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      containerRef.current.requestFullscreen();
    }
  };

  if (!isActive || !sandboxId) {
    return (
      <SandboxAsleepState
        label={`Wake Eva up to use ${name}.`}
        wake={isActive ? undefined : wake}
      />
    );
  }

  return (
    <div className="h-full flex flex-col" ref={containerRef}>
      {url && state === "running" ? (
        <div className="flex items-center justify-end gap-1 px-2 py-1">
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label={`Reload ${name}`}
            onClick={() => setIframeKey((k) => k + 1)}
          >
            <IconRefresh className="w-4 h-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Toggle fullscreen"
            onClick={toggleFullscreen}
          >
            <IconMaximize className="w-4 h-4" />
          </Button>
          <Button size="icon" variant="ghost" className="size-8" asChild>
            <a
              href={externalHref ?? ensureHttps(stripPreviewGrant(url))}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${name} in a new tab`}
            >
              <IconExternalLink className="w-4 h-4" />
            </a>
          </Button>
        </div>
      ) : null}
      <div className="flex-1 min-h-0 relative">
        {state === "loading" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-secondary z-10 gap-3">
            <Spinner size="lg" />
            <p className="text-sm text-muted-foreground">
              Waiting for {name} on port {port}...
            </p>
          </div>
        ) : null}
        {state === "error" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-10 p-4">
            <pre className="text-sm text-destructive whitespace-pre-wrap max-w-full max-h-48 overflow-auto scroll-fade-end rounded-surface bg-destructive/5 p-3">
              {error}
            </pre>
            <Button size="sm" variant="secondary" onClick={retry}>
              <IconRefresh className="w-4 h-4 mr-1" />
              Retry
            </Button>
          </div>
        ) : null}
        {url && state === "running" ? (
          <iframe
            key={iframeKey}
            src={ensureHttps(url)}
            className="absolute inset-0 w-full h-full border-0"
          />
        ) : null}
      </div>
    </div>
  );
}
