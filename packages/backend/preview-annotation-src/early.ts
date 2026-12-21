/**
 * React registers each renderer with the DevTools hook when it loads. This inline script runs before the app's
 * scripts, so a minimal hook here (the shape react-refresh also installs) lets the picker reach the renderer's
 * hooks dispatcher later. A hook that DevTools or react-refresh already installed is left as it is.
 */
function installReactDevtoolsHook(): void {
  if (Reflect.get(window, "__REACT_DEVTOOLS_GLOBAL_HOOK__")) return;
  let nextId = 0;
  const renderers = new Map<number, object>();
  const noop = () => {};
  Reflect.set(window, "__REACT_DEVTOOLS_GLOBAL_HOOK__", {
    renderers,
    supportsFiber: true,
    inject(renderer: object) {
      nextId += 1;
      renderers.set(nextId, renderer);
      return nextId;
    },
    checkDCE: noop,
    onScheduleFiberRoot: noop,
    onCommitFiberRoot: noop,
    onCommitFiberUnmount: noop,
    onPostCommitFiberRoot: noop,
    setStrictMode: noop,
  });
}

export function installPreviewHooks() {
  installReactDevtoolsHook();
  type RegisteredWebMcpTool = {
    name: string;
    title?: string;
    description: string;
    inputSchema: unknown;
    execute: (
      input: Record<string, unknown>,
      options: { signal: AbortSignal },
    ) => unknown;
    annotations?: { readOnlyHint?: boolean };
  };
  const compatibilityTools = new Map<string, RegisteredWebMcpTool>();
  let compatibilityContext: object | null = null;

  function normalizeToolName(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const name = value.trim();
    return /^[A-Za-z0-9_.-]{1,128}$/.test(name) ? name : null;
  }

  function modelContextOn(host: object): object | null {
    const value = Reflect.get(host, "modelContext");
    return value !== null && typeof value === "object" ? value : null;
  }

  function pageModelContext(): object | null {
    for (const host of [navigator, document, window]) {
      const ctx = modelContextOn(host);
      if (ctx && ctx !== compatibilityContext) return ctx;
    }
    return null;
  }

  function ensureModelContext(): void {
    if (pageModelContext()) return;
    const ctx = {
      registerTool(tool: RegisteredWebMcpTool) {
        const name = normalizeToolName(tool?.name);
        const description =
          typeof tool?.description === "string" ? tool.description.trim() : "";
        if (!name || !description || typeof tool?.execute !== "function") {
          throw new TypeError("Invalid WebMCP tool definition");
        }
        if (compatibilityTools.has(name)) {
          throw new DOMException(
            "A WebMCP tool with this name is already registered",
            "InvalidStateError",
          );
        }
        compatibilityTools.set(name, {
          name,
          title: typeof tool.title === "string" ? tool.title : undefined,
          description,
          inputSchema: tool.inputSchema,
          execute: tool.execute,
          annotations: tool.annotations,
        });
        return Promise.resolve();
      },
      getTools() {
        return Promise.resolve([...compatibilityTools.values()]);
      },
      executeTool(
        tool: { name: string },
        input: Record<string, unknown>,
        options?: { signal?: AbortSignal },
      ) {
        const registered = compatibilityTools.get(tool.name);
        if (!registered) {
          return Promise.reject(
            new DOMException("The WebMCP tool is stale", "InvalidStateError"),
          );
        }
        return Promise.resolve(
          registered.execute(input, {
            signal: options?.signal ?? new AbortController().signal,
          }),
        );
      },
    };
    try {
      Object.defineProperty(navigator, "modelContext", {
        value: ctx,
        configurable: true,
        writable: true,
      });
      compatibilityContext = ctx;
    } catch {
    }
  }
  ensureModelContext();

  const RING_MAX = 40;
  const CONSOLE_RING: Array<{ level: string; text: string; at: number }> = [];
  const NETWORK_RING: Array<{ url: string; status: number; at: number }> = [];

  function pushRing<T>(ring: T[], entry: T): void {
    ring.push(entry);
    if (ring.length > RING_MAX) {
      ring.splice(0, ring.length - RING_MAX);
    }
  }

  function stringifyConsoleArg(value: unknown): string {
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.message;
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return String(value);
    }
  }

  function wrapConsole(level: "log" | "info" | "warn" | "error"): void {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      pushRing(CONSOLE_RING, {
        level,
        text: args.map(stringifyConsoleArg).join(" ").slice(0, 400),
        at: Date.now(),
      });
      original(...args);
    };
  }
  wrapConsole("log");
  wrapConsole("info");
  wrapConsole("warn");
  wrapConsole("error");

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    return originalFetch(input, init).then((response) => {
      if (response.status >= 400) {
        pushRing(NETWORK_RING, {
          url: url.slice(0, 300),
          status: response.status,
          at: Date.now(),
        });
      }
      return response;
    });
  };

  function originOf(url: string): string {
    try {
      return new URL(url).origin;
    } catch {
      return "";
    }
  }

  function injectedParentOrigin(): string {
    const raw = Reflect.get(window, "__evaPreviewParentOrigin");
    Reflect.deleteProperty(window, "__evaPreviewParentOrigin");
    return typeof raw === "string" && raw ? originOf(raw) : "";
  }

  const parentOrigin =
    injectedParentOrigin() ||
    originOf(window.location.ancestorOrigins?.item(0) ?? "") ||
    (document.referrer ? originOf(document.referrer) : "");

  return { compatibilityTools, compatibilityContext, normalizeToolName, pageModelContext, CONSOLE_RING, NETWORK_RING, parentOrigin };
}
