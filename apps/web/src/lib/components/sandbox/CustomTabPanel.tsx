import { useEffect, useEffectEvent, useRef, useState } from "react";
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
import { waitForSandboxPage } from "@/lib/components/sandbox/sandboxPage";
import {
  SANDBOX_PAGE_RETRY_MS,
  useSandboxPage,
} from "@/lib/components/sandbox/useSandboxPage";
import {
  SandboxAsleepState,
  type SandboxWake,
} from "@/lib/components/sandbox/SandboxAsleepState";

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

/** One page per running sandbox and port: a change of either starts from nothing. */
export function CustomTabPanel(props: CustomTabPanelProps) {
  return (
    <RunningCustomTab
      key={`${props.sandboxId ?? ""}:${props.isActive}:${props.port}:${props.previewPort}`}
      {...props}
    />
  );
}

function RunningCustomTab({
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
  const { state, dispatch, begin, cancel } = useSandboxPage<string>();
  const [iframeKey, setIframeKey] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const getPreviewUrl = useAction(api.sandbox.getPreviewUrl);

  const load = async () => {
    if (!isActive || !sandboxId) return;
    const signal = begin();
    dispatch({ type: "reload", stale: null });
    const wait = await waitForSandboxPage({
      signal,
      maxAttempts: MAX_ATTEMPTS,
      retryDelay: () => SANDBOX_PAGE_RETRY_MS,
      check: () =>
        getPreviewUrl({
          sandboxId,
          port: previewPort,
          customTabPort: port,
          checkReady: true,
          repoId,
        }),
    });
    switch (wait.kind) {
      case "ready":
        dispatch({ type: "ready", page: wait.result.url });
        return;
      case "exhausted":
        dispatch({
          type: "failed",
          message: `${name} did not become reachable on port ${port}.`,
        });
        return;
      case "failed":
        dispatch({
          type: "failed",
          message: wait.error?.message ?? `Failed to load ${name}.`,
        });
        return;
      case "aborted":
        return;
    }
  };

  const loadInForeground = useEffectEvent(() => {
    if (state.status === "idle" || state.status === "loading") void load();
  });
  const stopLoading = useEffectEvent(cancel);
  useEffect(() => {
    if (!isForeground) return;
    loadInForeground();
    return () => stopLoading();
  }, [isForeground]);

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

  const url = state.status === "ready" ? state.page : null;

  return (
    <div className="h-full flex flex-col" ref={containerRef}>
      {url !== null ? (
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
        {url === null && state.status !== "failed" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-secondary z-10 gap-3">
            <Spinner size="lg" />
            <p className="text-sm text-muted-foreground">
              Waiting for {name} on port {port}...
            </p>
          </div>
        ) : null}
        {state.status === "failed" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-10 p-4">
            <pre className="text-sm text-destructive whitespace-pre-wrap max-w-full max-h-48 overflow-auto scroll-fade rounded-surface bg-destructive/5 p-3">
              {state.message}
            </pre>
            <Button size="sm" variant="secondary" onClick={load}>
              <IconRefresh className="w-4 h-4 mr-1" />
              Retry
            </Button>
          </div>
        ) : null}
        {url !== null ? (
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
