import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { useAction } from "convex/react";
import { useSessionStorage } from "usehooks-ts";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { Spinner, Button } from "@vvedantb/ui";
import {
  IconRefresh,
  IconMaximize,
  IconExternalLink,
  IconPlayerStop,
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

export interface StartResult {
  success: boolean;
  message?: string;
  logs?: string;
  transformUrl?: (url: string) => string;
}

function startErrorMessage(
  result: { message?: string; logs?: string },
  fallback: string,
): string {
  const message = result.message ?? fallback;
  if (!result.logs) return message;
  return `${message}\n\nLogs:\n${result.logs}`;
}

function errorText(error: Error | null, fallback: string): string {
  return error?.message ?? fallback;
}

function viewerTransform(
  result: StartResult,
  fallback: ((url: string) => string) | undefined,
): ((url: string) => string) | undefined {
  return result.transformUrl ?? fallback;
}

interface SandboxIframeServiceProps {
  cacheNamespace: string;
  cacheKey: string;
  sandboxId: string | undefined;
  isActive: boolean;
  repoId: Id<"githubRepos">;
  port: number;
  startAction: () => Promise<StartResult>;
  stopAction: () => Promise<unknown>;
  transformUrl?: (url: string) => string;
  onReady?: (url: string) => void;
  ensureStartedBeforeReady?: boolean;
  maxAttempts: number;
  icon: ComponentType<{ className?: string }>;
  inactiveLabel: string;
  idleLabel: string;
  startLabel: string;
  startingLabel: string;
  pollFailedError: string;
  startFailedError: string;
  loadFailedError: string;
  iframeAllow?: string;
  autoStartKey?: number;
  externalHref?: string;
  wake?: SandboxWake;
}

/** One service per running sandbox: a sleep or a new sandbox starts from nothing, never from the old address. */
export function SandboxIframeService(props: SandboxIframeServiceProps) {
  return (
    <RunningIframeService
      key={`${props.sandboxId ?? ""}:${props.isActive}`}
      {...props}
    />
  );
}

function RunningIframeService({
  cacheNamespace,
  cacheKey,
  sandboxId,
  isActive,
  repoId,
  port,
  startAction,
  stopAction,
  transformUrl,
  onReady,
  ensureStartedBeforeReady = false,
  maxAttempts,
  icon: Icon,
  inactiveLabel,
  idleLabel,
  startLabel,
  startingLabel,
  pollFailedError,
  startFailedError,
  loadFailedError,
  iframeAllow,
  autoStartKey,
  externalHref,
  wake,
}: SandboxIframeServiceProps) {
  const [cachedUrl, setCachedUrl] = useSessionStorage<string | null>(
    `eva:${cacheNamespace}:${cacheKey}:${sandboxId ?? "no-sandbox"}`,
    null,
  );

  const { state, dispatch, begin, cancel } = useSandboxPage<string>();
  const [iframeKey, setIframeKey] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const handledAutoStartKey = useRef<number | undefined>(undefined);
  const refreshIframe = () => {
    setIframeKey((k) => k + 1);
  };

  const getPreviewUrl = useAction(api.sandbox.getPreviewUrl);

  const start = async () => {
    if (!sandboxId) return;
    const signal = begin();
    dispatch({ type: "reload", stale: null });

    const check = () =>
      getPreviewUrl({ sandboxId, port, checkReady: true, repoId });
    const accept = (rawUrl: string, transform: StartResult["transformUrl"]) => {
      const url = transform ? transform(rawUrl) : rawUrl;
      dispatch({ type: "ready", page: url });
      setCachedUrl(stripPreviewGrant(url));
      onReady?.(url);
    };

    try {
      if (!ensureStartedBeforeReady) {
        const existing = await check();
        if (signal.aborted) return;
        if (existing.ready) {
          accept(existing.url, transformUrl);
          return;
        }
      }
      const result = await startAction();
      if (signal.aborted) return;
      if (!result.success) {
        dispatch({
          type: "failed",
          message: startErrorMessage(result, startFailedError),
        });
        return;
      }
      const wait = await waitForSandboxPage({
        check,
        signal,
        maxAttempts,
        retryDelay: () => SANDBOX_PAGE_RETRY_MS,
      });
      switch (wait.kind) {
        case "ready":
          accept(wait.result.url, viewerTransform(result, transformUrl));
          return;
        case "exhausted":
          dispatch({ type: "failed", message: pollFailedError });
          return;
        case "failed":
          dispatch({
            type: "failed",
            message: errorText(wait.error, loadFailedError),
          });
          return;
        case "aborted":
      }
    } catch (err) {
      if (signal.aborted) return;
      dispatch({
        type: "failed",
        message: err instanceof Error ? err.message : startFailedError,
      });
    }
  };

  const stop = async () => {
    if (!sandboxId) return;
    cancel();
    dispatch({ type: "reset" });
    setCachedUrl(null);
    try {
      await stopAction();
    } catch {
    }
  };

  /* eslint-disable no-effect/no-adjust-state-on-prop-change, no-effect/no-event-handler, no-effect/no-chain-state-updates, no-effect/no-pass-data-to-parent */
  useEffect(() => {
    if (isActive && sandboxId && state.status === "idle") {
      const autoStart =
        autoStartKey !== undefined &&
        handledAutoStartKey.current !== autoStartKey;
      if (autoStart) handledAutoStartKey.current = autoStartKey;
      if (autoStart || cachedUrl) void start();
    }
    if (!isActive) {
      setCachedUrl(null);
    }
  }, [
    isActive,
    sandboxId,
    state,
    cachedUrl,
    setCachedUrl,
    start,
    autoStartKey,
  ]);
  /* eslint-enable no-effect/no-adjust-state-on-prop-change, no-effect/no-event-handler, no-effect/no-chain-state-updates, no-effect/no-pass-data-to-parent */
  const settleOnHide = useEffectEvent(() => {
    cancel();
    if (state.status === "loading") dispatch({ type: "reset" });
  });
  useEffect(() => () => settleOnHide(), []);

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
        icon={Icon}
        label={inactiveLabel}
        wake={isActive ? undefined : wake}
      />
    );
  }

  if (state.status === "idle") {
    return (
      <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-3">
        <Icon className="w-12 h-12 opacity-50" />
        <p className="text-sm">{idleLabel}</p>
        <Button size="sm" variant="secondary" onClick={start}>
          {startLabel}
        </Button>
      </div>
    );
  }

  const url = state.status === "ready" ? state.page : null;

  return (
    <div className="h-full flex flex-col" ref={containerRef}>
      {url !== null && (
        <div className="flex items-center justify-end gap-1 pb-1 mb-1 px-2 py-1">
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Reload"
            onClick={refreshIframe}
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
              aria-label="Open in a new tab"
            >
              <IconExternalLink className="w-4 h-4" />
            </a>
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-8 text-destructive hover:bg-destructive/10"
            aria-label="Stop"
            onClick={stop}
          >
            <IconPlayerStop className="w-4 h-4" />
          </Button>
        </div>
      )}
      <div className="flex-1 min-h-0 relative">
        {state.status === "loading" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-secondary z-10 gap-3">
            <Spinner size="lg" />
            <p className="text-sm text-muted-foreground">{startingLabel}</p>
          </div>
        )}
        {state.status === "failed" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-10 p-4">
            <pre className="text-sm text-destructive whitespace-pre-wrap max-w-full max-h-48 overflow-auto scroll-fade rounded-surface bg-destructive/5 p-3">
              {state.message}
            </pre>
            <Button size="sm" variant="secondary" onClick={start}>
              <IconRefresh className="w-4 h-4 mr-1" />
              Retry
            </Button>
          </div>
        )}
        {url !== null && (
          <iframe
            key={iframeKey}
            src={ensureHttps(url)}
            className="absolute inset-0 w-full h-full border-0"
            allow={iframeAllow}
          />
        )}
      </div>
    </div>
  );
}
