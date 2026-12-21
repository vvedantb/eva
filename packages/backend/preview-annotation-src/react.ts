import type { PreviewSourceLocation } from "@eva/shared/previewAnnotationContext";
import { resolveSourcePosition, type StackFrame } from "./sourceMap";

// React fiber work tags (react-reconciler/src/ReactWorkTags.js).
const FUNCTION_COMPONENT = 0;
const CLASS_COMPONENT = 1;
const INDETERMINATE_COMPONENT = 2;
const FORWARD_REF = 11;
const MEMO_COMPONENT = 14;
const SIMPLE_MEMO_COMPONENT = 15;
const INCOMPLETE_CLASS_COMPONENT = 17;
const INCOMPLETE_FUNCTION_COMPONENT = 28;

const MAX_COMPONENTS = 6;
const MAX_FIBER_DEPTH = 60;
const MAX_SOURCE_FRAMES = 8;

const INTERNAL_NAMES = new Set([
  "Fragment",
  "Suspense",
  "StrictMode",
  "Profiler",
  "Activity",
  "HotReload",
  "Root",
  "ErrorBoundaryHandler",
  "AppRouter",
  "Router",
  "InnerLayoutRouter",
  "OuterLayoutRouter",
  "RenderFromTemplateContext",
  "ScrollAndFocusHandler",
  "RedirectBoundary",
  "RedirectErrorBoundary",
  "NotFoundBoundary",
  "LoadingBoundary",
  "HTTPAccessFallbackBoundary",
  "HTTPAccessFallbackErrorBoundary",
  "DevRootHTTPAccessFallbackBoundary",
  "ReactDevOverlay",
]);
const INTERNAL_PATTERN = /^(Client(Page|Segment)Root|Segment(ViewNode|StateProvider)|LayoutSegment|Server(Root|Insert))/;

/** Stack frames from library code, React itself, or the browser; never the user's JSX. */
const LIBRARY_FRAME =
  /\/node_modules\/|\/\.vite\/deps\/|\/__eva_preview_proxy\/|react-dom|react\.(development|production)|react-stack-bottom-frame|<anonymous>/;

function objectAt(target: object, key: string): object | null {
  const value: unknown = Reflect.get(target, key);
  return value !== null && (typeof value === "object" || typeof value === "function") ? value : null;
}

function fiberOf(element: Element): object | null {
  for (const key of Object.keys(element)) {
    if (key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$")) {
      return objectAt(element, key);
    }
  }
  return null;
}

function typeName(type: object | null): string | null {
  if (!type) return null;
  const displayName: unknown = Reflect.get(type, "displayName");
  if (typeof displayName === "string" && displayName) return displayName;
  const name: unknown = typeof type === "function" ? Reflect.get(type, "name") : undefined;
  return typeof name === "string" && name ? name : null;
}

function componentName(fiber: object): string | null {
  const tag: unknown = Reflect.get(fiber, "tag");
  const type = objectAt(fiber, "type");
  const elementType = objectAt(fiber, "elementType");
  switch (tag) {
    case FUNCTION_COMPONENT:
    case CLASS_COMPONENT:
    case INDETERMINATE_COMPONENT:
    case INCOMPLETE_CLASS_COMPONENT:
    case INCOMPLETE_FUNCTION_COMPONENT:
      return typeName(type);
    case FORWARD_REF:
      return typeName(elementType) ?? typeName(elementType ? objectAt(elementType, "render") : null);
    case MEMO_COMPONENT:
    case SIMPLE_MEMO_COMPONENT:
      return typeName(elementType) ?? typeName(elementType ? objectAt(elementType, "type") : null) ?? typeName(type);
    default:
      return null;
  }
}

/** React 19 records the Server Components that produced a client fiber in `_debugInfo` (Next.js App Router pages). */
function serverComponentNames(fiber: object): string[] {
  const info: unknown = Reflect.get(fiber, "_debugInfo");
  if (!Array.isArray(info)) return [];
  const names: string[] = [];
  for (const entry of info) {
    const name: unknown = entry && typeof entry === "object" ? Reflect.get(entry, "name") : undefined;
    if (typeof name === "string" && name) names.push(name);
  }
  return names;
}

function isUserComponent(name: string): boolean {
  if (name.length <= 2 || (name.length <= 3 && name === name.toLowerCase())) return false;
  return !INTERNAL_NAMES.has(name) && !INTERNAL_PATTERN.test(name);
}

/** Named components from the element outwards, innermost first. Skips React and framework internals and minified names. */
export function collectReactNames(element: Element, max = MAX_COMPONENTS): string[] {
  const names: string[] = [];
  let fiber = fiberOf(element);
  for (let depth = 0; fiber && depth < MAX_FIBER_DEPTH && names.length < max; depth += 1) {
    for (const name of [componentName(fiber), ...serverComponentNames(fiber)]) {
      if (name && isUserComponent(name) && names[names.length - 1] !== name) names.push(name);
    }
    fiber = objectAt(fiber, "return");
  }
  return names;
}

function parseStackFrame(line: string): StackFrame | null {
  const match = /^\s*at (?:.*? \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line) ?? /^[^@]*@(.+?):(\d+):(\d+)\s*$/.exec(line);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  return { url: match[1], line: Number(match[2]), column: Number(match[3]) };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** First frame outside library code; with `name`, the first frame of that function (the probed component). */
function firstUserFrame(stack: string, name?: string): StackFrame | null {
  const own = name ? new RegExp(`(?:at (?:Object\\.)?|^)${escapeRegExp(name)}(?: \\(|@| \\[)`) : null;
  for (const line of stack.split("\n")) {
    if (LIBRARY_FRAME.test(line)) continue;
    if (own && !own.test(line.trim())) continue;
    const frame = parseStackFrame(line);
    if (frame) return frame;
  }
  return null;
}

type SourceCandidate =
  | { kind: "exact"; source: PreviewSourceLocation }
  | { kind: "frame"; frame: StackFrame; component?: string };

function fiberLabel(fiber: object, depth: number): string | undefined {
  if (depth === 0) return undefined;
  const type: unknown = Reflect.get(fiber, "type");
  return componentName(fiber) ?? (typeof type === "string" ? type : undefined);
}

/**
 * Where the element's JSX was written, nearest first. React 16–18 dev builds keep `_debugSource` (exact file and line);
 * React 19 keeps `_debugStack`, an Error captured at the JSX call, whose position needs the dev server's source map.
 */
function sourceCandidates(element: Element): SourceCandidate[] {
  const out: SourceCandidate[] = [];
  let fiber = fiberOf(element);
  for (let depth = 0; fiber && depth < MAX_FIBER_DEPTH && out.length < MAX_SOURCE_FRAMES; depth += 1) {
    const component = fiberLabel(fiber, depth);
    const debugSource = objectAt(fiber, "_debugSource");
    const fileName: unknown = debugSource ? Reflect.get(debugSource, "fileName") : undefined;
    if (debugSource && typeof fileName === "string" && fileName && !LIBRARY_FRAME.test(fileName)) {
      const line: unknown = Reflect.get(debugSource, "lineNumber");
      const column: unknown = Reflect.get(debugSource, "columnNumber");
      out.push({
        kind: "exact",
        source: {
          file: fileName,
          ...(typeof line === "number" && line > 0 ? { line } : {}),
          ...(typeof column === "number" && column > 0 ? { column } : {}),
          ...(component ? { component } : {}),
          kind: "jsx",
        },
      });
      break;
    }
    const debugStack = objectAt(fiber, "_debugStack");
    const stack: unknown = debugStack ? Reflect.get(debugStack, "stack") : undefined;
    const frame = typeof stack === "string" ? firstUserFrame(stack) : null;
    if (frame) out.push({ kind: "frame", frame, ...(component ? { component } : {}) });
    fiber = objectAt(fiber, "return");
  }
  return out;
}

type ProbeTarget = { call: (props: object) => void; name: string };

function probeTarget(fiber: object): ProbeTarget | null {
  const tag: unknown = Reflect.get(fiber, "tag");
  const elementType = objectAt(fiber, "elementType");
  const fn =
    tag === FORWARD_REF
      ? elementType && objectAt(elementType, "render")
      : tag === MEMO_COMPONENT || tag === SIMPLE_MEMO_COMPONENT
        ? elementType && objectAt(elementType, "type")
        : tag === FUNCTION_COMPONENT || tag === INDETERMINATE_COMPONENT
          ? objectAt(fiber, "type")
          : null;
  if (typeof fn !== "function") return null;
  const prototype = objectAt(fn, "prototype");
  if (prototype && Reflect.get(prototype, "isReactComponent")) return null;
  const name: unknown = Reflect.get(fn, "name");
  return {
    call: (props) => {
      Reflect.apply(fn, undefined, [props]);
    },
    name: typeof name === "string" ? name.replace(/^bound /, "") : "",
  };
}

type DispatcherSlot = { get: () => object | null; set: (dispatcher: object | null) => void };

/** The renderer's hooks dispatcher, via the DevTools hook (`early.ts` installs one before the app loads). React 19 keeps it in `.H`, React 16–18 in `.current`. */
function dispatcherSlot(): DispatcherSlot | null {
  const hook = objectAt(window, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
  const renderers: unknown = hook ? Reflect.get(hook, "renderers") : null;
  if (!(renderers instanceof Map)) return null;
  for (const renderer of renderers.values()) {
    const ref = renderer && typeof renderer === "object" ? objectAt(renderer, "currentDispatcherRef") : null;
    const key = ref ? ("H" in ref ? "H" : "current" in ref ? "current" : null) : null;
    if (!ref || !key) continue;
    return { get: () => objectAt(ref, key), set: (dispatcher) => Reflect.set(ref, key, dispatcher) };
  }
  return null;
}

const PROBE_MESSAGE = "eva-source-probe";
const MAX_PROBE_DEPTH = 15;
const probed = new WeakMap<object, StackFrame | null>();

/**
 * Where a component is defined, for builds without JSX debug info (React 19.0, some SWC setups). Calls the component
 * with a hooks dispatcher that throws on first use and reads the component's frame from that error's stack.
 */
function probeComponent(fiber: object, slot: DispatcherSlot): StackFrame | null {
  const target = probeTarget(fiber);
  const key = objectAt(fiber, "elementType") ?? objectAt(fiber, "type");
  if (!target || !target.name || !key) return null;
  if (probed.has(key)) return probed.get(key) ?? null;
  let frame: StackFrame | null = null;
  const original = slot.get();
  slot.set(
    new Proxy(
      {},
      {
        get() {
          throw new Error(PROBE_MESSAGE);
        },
      },
    ),
  );
  try {
    target.call({});
  } catch (error) {
    if (error instanceof Error && error.message === PROBE_MESSAGE && error.stack) {
      frame = firstUserFrame(error.stack, target.name);
    }
  } finally {
    slot.set(original);
  }
  probed.set(key, frame);
  return frame;
}

async function probeSource(element: Element): Promise<PreviewSourceLocation | undefined> {
  const slot = dispatcherSlot();
  if (!slot) return undefined;
  let fiber = fiberOf(element);
  for (let depth = 0; fiber && depth < MAX_PROBE_DEPTH; depth += 1) {
    const frame = probeComponent(fiber, slot);
    const component = componentName(fiber);
    if (frame) {
      const position = await resolveSourcePosition(frame);
      if (position && !LIBRARY_FRAME.test(position.file)) {
        return { ...position, ...(component ? { component } : {}), kind: "component" };
      }
    }
    fiber = objectAt(fiber, "return");
  }
  return undefined;
}

const pending = new WeakMap<Element, Promise<PreviewSourceLocation | undefined>>();

/** The source file and line of the JSX that rendered `element`, else of the nearest component's definition. Dev builds only. Cached per element. */
export function resolveElementSource(element: Element): Promise<PreviewSourceLocation | undefined> {
  const cached = pending.get(element);
  if (cached) return cached;
  const result = (async () => {
    for (const candidate of sourceCandidates(element)) {
      if (candidate.kind === "exact") return candidate.source;
      const position = await resolveSourcePosition(candidate.frame);
      if (!position || LIBRARY_FRAME.test(position.file)) continue;
      return { ...position, ...(candidate.component ? { component: candidate.component } : {}), kind: "jsx" as const };
    }
    return probeSource(element);
  })().catch(() => undefined);
  pending.set(element, result);
  return result;
}
