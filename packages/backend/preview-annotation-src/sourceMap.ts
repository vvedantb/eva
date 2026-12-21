import type { PreviewSourceLocation } from "@eva/shared/previewAnnotationContext";

export interface StackFrame {
  url: string;
  line: number;
  column: number;
}

type SourcePosition = Omit<PreviewSourceLocation, "component" | "kind">;

/** [generated column, source index, original line, original column], all 0-based. */
type Segment = [number, number, number, number];

interface DecodedMap {
  sources: string[];
  lines: Segment[][];
}

interface Section {
  line: number;
  column: number;
  map: SourceMap;
}

type SourceMap = { kind: "flat"; map: DecodedMap } | { kind: "sections"; sections: Section[] };

const FETCH_TIMEOUT_MS = 2500;
const SOURCE_FILE = /\.(m?[jt]sx?|vue|svelte|astro)$/;
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const maps = new Map<string, Promise<SourceMap | null>>();

async function fetchText(url: string): Promise<{ text: string; header: string | null } | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { credentials: "same-origin", signal: controller.signal });
    if (!response.ok) return null;
    return {
      text: await response.text(),
      header: response.headers.get("SourceMap") ?? response.headers.get("X-SourceMap"),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function decodeVlq(segment: string): number[] {
  const values: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of segment) {
    const digit = BASE64.indexOf(char);
    if (digit < 0) return [];
    value += (digit & 31) * 2 ** shift;
    if (digit & 32) {
      shift += 5;
      continue;
    }
    values.push(value % 2 === 1 ? -Math.floor(value / 2) : value / 2);
    value = 0;
    shift = 0;
  }
  return values;
}

function decodeMappings(mappings: string): Segment[][] {
  const lines: Segment[][] = [];
  let source = 0;
  let originalLine = 0;
  let originalColumn = 0;
  for (const text of mappings.split(";")) {
    const segments: Segment[] = [];
    let column = 0;
    for (const raw of text.split(",")) {
      if (!raw) continue;
      const [dColumn = 0, dSource, dLine, dOriginalColumn] = decodeVlq(raw);
      column += dColumn;
      if (dSource === undefined || dLine === undefined || dOriginalColumn === undefined) continue;
      source += dSource;
      originalLine += dLine;
      originalColumn += dOriginalColumn;
      segments.push([column, source, originalLine, originalColumn]);
    }
    lines.push(segments);
  }
  return lines;
}

function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

function toSourceMap(json: object, mapUrl: string): SourceMap | null {
  const sections: unknown = Reflect.get(json, "sections");
  if (Array.isArray(sections)) {
    const out: Section[] = [];
    for (const section of sections) {
      if (typeof section !== "object" || section === null) continue;
      const offset: unknown = Reflect.get(section, "offset");
      const map: unknown = Reflect.get(section, "map");
      if (typeof offset !== "object" || offset === null || typeof map !== "object" || map === null) continue;
      const line: unknown = Reflect.get(offset, "line");
      const column: unknown = Reflect.get(offset, "column");
      const inner = toSourceMap(map, mapUrl);
      if (typeof line === "number" && typeof column === "number" && inner) out.push({ line, column, map: inner });
    }
    return { kind: "sections", sections: out };
  }
  const mappings = stringAt(json, "mappings");
  const rawSources: unknown = Reflect.get(json, "sources");
  if (mappings === undefined || !Array.isArray(rawSources)) return null;
  const root = stringAt(json, "sourceRoot") ?? "";
  const sources = rawSources.map((source) =>
    typeof source === "string" ? cleanSourcePath(root && !root.endsWith("/") ? `${root}/${source}` : root + source, mapUrl) : "",
  );
  return { kind: "flat", map: { sources, lines: decodeMappings(mappings) } };
}

function decodeDataUrl(url: string): string | null {
  const comma = url.indexOf(",");
  if (comma < 0) return null;
  const body = url.slice(comma + 1);
  try {
    if (!/;base64$/i.test(url.slice(0, comma))) return decodeURIComponent(body);
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function lastSourceMappingUrl(script: string): string | null {
  const pattern = /\/[/*][#@]\s*sourceMappingURL=([^\s'"*]+)/g;
  let found: string | null = null;
  for (let match = pattern.exec(script); match; match = pattern.exec(script)) found = match[1] ?? null;
  return found;
}

async function loadSourceMap(scriptUrl: string): Promise<SourceMap | null> {
  const script = await fetchText(scriptUrl);
  if (!script) return null;
  const reference = script.header ?? lastSourceMappingUrl(script.text);
  if (!reference) return null;
  let mapUrl = scriptUrl;
  let text: string | null;
  if (reference.startsWith("data:")) {
    text = decodeDataUrl(reference);
  } else {
    mapUrl = new URL(reference, scriptUrl).href;
    text = (await fetchText(mapUrl))?.text ?? null;
  }
  if (!text) return null;
  try {
    const json: unknown = JSON.parse(text);
    return typeof json === "object" && json !== null ? toSourceMap(json, mapUrl) : null;
  } catch {
    return null;
  }
}

/** Turns a source map entry or a dev server URL into the path an agent can open, such as `src/App.tsx`. */
function cleanSourcePath(raw: string, base: string): string {
  const bundlerPath = raw
    .replace(/^webpack(-internal)?:\/\/[^/]*\//, "")
    .replace(/^turbopack:\/\/\/(\[project\]\/)?/, "")
    .replace(/^\([^)]+\)\//, "");
  if (bundlerPath !== raw) return bundlerPath.replace(/^\.\//, "").replace(/[?#].*$/, "");
  if (raw.startsWith("/")) return raw.replace(/[?#].*$/, "");
  try {
    const url = new URL(raw, base);
    if (url.protocol === "file:") return decodeURIComponent(url.pathname);
    if (url.origin === window.location.origin) return decodeURIComponent(url.pathname).replace(/^\/(@fs)?/, "");
    return url.href.replace(/[?#].*$/, "");
  } catch {
    return raw;
  }
}

function lookup(map: SourceMap, line: number, column: number): SourcePosition | null {
  if (map.kind === "sections") {
    let match: Section | undefined;
    for (const section of map.sections) {
      if (section.line > line || (section.line === line && section.column > column)) break;
      match = section;
    }
    if (!match) return null;
    return lookup(match.map, line - match.line, line === match.line ? column - match.column : column);
  }
  const segments = map.map.lines[line];
  if (!segments) return null;
  let best: Segment | undefined;
  for (const segment of segments) {
    if (segment[0] > column) break;
    best = segment;
  }
  const file = best ? map.map.sources[best[1]] : undefined;
  if (!best || !file) return null;
  return { file, line: best[2] + 1, column: best[3] + 1 };
}

/**
 * Maps a browser stack frame (positions in the code the dev server served) back to the original file and line
 * through the dev server's source map. Without a map, keeps the file only: its line would point at transformed code.
 */
export async function resolveSourcePosition(frame: StackFrame): Promise<SourcePosition | null> {
  if (/^https?:/.test(frame.url)) {
    let map = maps.get(frame.url);
    if (!map) {
      map = loadSourceMap(frame.url);
      maps.set(frame.url, map);
    }
    const resolved = await map;
    const position = resolved ? lookup(resolved, frame.line - 1, frame.column - 1) : null;
    if (position) return position;
  }
  const file = cleanSourcePath(frame.url, window.location.href);
  return SOURCE_FILE.test(file) ? { file } : null;
}
