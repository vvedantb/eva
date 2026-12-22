/** A page served from the sandbox: `stale` is the last good page, still on screen while the next one loads. */
export type SandboxPage<T> =
  | { status: "idle" }
  | { status: "loading"; stale: T | null }
  | { status: "ready"; page: T }
  | { status: "failed"; message: string; stale: T | null };

export type SandboxPageEvent<T> =
  | { type: "check" }
  | { type: "waiting" }
  | { type: "reload"; stale: T | null }
  | { type: "ready"; page: T }
  | { type: "failed"; message: string }
  | { type: "reset" };

export function shownSandboxPage<T>(state: SandboxPage<T>): T | null {
  switch (state.status) {
    case "idle":
      return null;
    case "ready":
      return state.page;
    case "loading":
    case "failed":
      return state.stale;
  }
}

export function reduceSandboxPage<T>(
  state: SandboxPage<T>,
  event: SandboxPageEvent<T>,
): SandboxPage<T> {
  const shown = shownSandboxPage(state);
  switch (event.type) {
    case "check":
      if (state.status === "loading") return state;
      return shown === null
        ? { status: "loading", stale: null }
        : { status: "ready", page: shown };
    case "waiting":
      return { status: "loading", stale: shown };
    case "reload":
      return { status: "loading", stale: event.stale };
    case "ready":
      return { status: "ready", page: event.page };
    case "failed":
      return { status: "failed", message: event.message, stale: shown };
    case "reset":
      return state.status === "idle" ? state : { status: "idle" };
  }
}

type SandboxPageWait<R> =
  | { kind: "ready"; result: R; misses: number }
  | { kind: "exhausted" }
  | { kind: "failed"; error: Error | null }
  | { kind: "aborted" };

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

/** Asks until the page is ready. An aborted wait never reports a result, so a late answer cannot win. */
export async function waitForSandboxPage<R extends { ready: boolean }>({
  check,
  signal,
  retryDelay,
  maxAttempts = Infinity,
  onWaiting,
}: {
  check: () => Promise<R>;
  signal: AbortSignal;
  retryDelay: (misses: number) => number;
  maxAttempts?: number;
  onWaiting?: () => void;
}): Promise<SandboxPageWait<R>> {
  for (let misses = 0; misses < maxAttempts; misses += 1) {
    if (signal.aborted) return { kind: "aborted" };
    let result: R;
    try {
      result = await check();
    } catch (error) {
      if (signal.aborted) return { kind: "aborted" };
      return { kind: "failed", error: error instanceof Error ? error : null };
    }
    if (signal.aborted) return { kind: "aborted" };
    if (result.ready) return { kind: "ready", result, misses };
    onWaiting?.();
    if (misses + 1 < maxAttempts) await sleep(retryDelay(misses), signal);
  }
  return signal.aborted ? { kind: "aborted" } : { kind: "exhausted" };
}
