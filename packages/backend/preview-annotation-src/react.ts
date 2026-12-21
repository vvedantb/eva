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
const LIBRARY_FRAME = /\/node_modules\/|\/\.vite\/deps\/|react-dom|react\.(development|production)|react-stack-bottom-frame|<anonymous>/;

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

function isUserComponent(name: string): boolean {
  if (name.length <= 2 || (name.length <= 3 && name === name.toLowerCase())) return false;
  return !INTERNAL_NAMES.has(name) && !INTERNAL_PATTERN.test(name);
}

/** Named components from the element outwards, innermost first. Skips React and framework internals and minified names. */
export function collectReactNames(element: Element, max = MAX_COMPONENTS): string[] {
  const names: string[] = [];
  let fiber = fiberOf(element);
  for (let depth = 0; fiber && depth < MAX_FIBER_DEPTH && names.length < max; depth += 1) {
    const name = componentName(fiber);
    if (name && isUserComponent(name) && names[names.length - 1] !== name) names.push(name);
    fiber = objectAt(fiber, "return");
  }
  return names;
}

function parseStackFrame(line: string): StackFrame | null {
  const match = /^\s*at (?:.*? \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line) ?? /^[^@]*@(.+?):(\d+):(\d+)\s*$/.exec(line);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  return { url: match[1], line: Number(match[2]), column: Number(match[3]) };
}

function firstUserFrame(stack: string): StackFrame | null {
  for (const line of stack.split("\n")) {
    if (LIBRARY_FRAME.test(line)) continue;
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

const pending = new WeakMap<Element, Promise<PreviewSourceLocation | undefined>>();

/** The source file and line of the JSX that rendered `element`, from React's dev-only debug info. Cached per element. */
export function resolveElementSource(element: Element): Promise<PreviewSourceLocation | undefined> {
  const cached = pending.get(element);
  if (cached) return cached;
  const result = (async () => {
    for (const candidate of sourceCandidates(element)) {
      if (candidate.kind === "exact") return candidate.source;
      const position = await resolveSourcePosition(candidate.frame);
      if (!position || LIBRARY_FRAME.test(position.file)) continue;
      return { ...position, ...(candidate.component ? { component: candidate.component } : {}) };
    }
    return undefined;
  })().catch(() => undefined);
  pending.set(element, result);
  return result;
}
