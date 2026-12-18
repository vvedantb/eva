export interface DiffHunk {
  file: string;
  header: string;
  body: string;
}

export const IGNORED_FILE_NAMES: ReadonlySet<string> = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lockb",
  "bun.lock",
  "Cargo.lock",
  "poetry.lock",
  "Gemfile.lock",
  "composer.lock",
]);

export const IGNORED_PATH_PATTERNS: ReadonlyArray<RegExp> = [
  /\.generated\.[cm]?[jt]sx?$/,
  /(^|\/)_generated\//,
  /\.min\.[cm]?js$/,
  /(^|\/)dist\//,
];

export const MAX_HUNK_CHARS = 3_000;

const TRUNCATION_MARKER = "\n… (hunk truncated)";

export function clipToLineBoundary(
  text: string,
  max: number,
): { text: string; clipped: boolean } {
  if (text.length <= max) return { text, clipped: false };
  const boundary = text.lastIndexOf("\n", max);
  return {
    text: boundary > 0 ? text.slice(0, boundary) : text.slice(0, max),
    clipped: true,
  };
}

function stripPrefix(path: string): string {
  return path.startsWith("a/") || path.startsWith("b/") ? path.slice(2) : path;
}

function basename(path: string): string {
  const cut = path.lastIndexOf("/");
  return cut < 0 ? path : path.slice(cut + 1);
}

export function isIgnoredFile(path: string): boolean {
  if (IGNORED_FILE_NAMES.has(basename(path))) return true;
  return IGNORED_PATH_PATTERNS.some((pattern) => pattern.test(path));
}

function blockFilePath(lines: readonly string[]): string | null {
  let newPath: string | null = null;
  let oldPath: string | null = null;
  for (const line of lines) {
    if (line.startsWith("@@")) break;
    if (line.startsWith("+++ ")) newPath = line.slice(4).trim();
    else if (line.startsWith("--- ")) oldPath = line.slice(4).trim();
  }
  if (newPath !== null && newPath !== "/dev/null") return stripPrefix(newPath);
  if (oldPath !== null && oldPath !== "/dev/null") return stripPrefix(oldPath);
  return null;
}

function isBinaryBlock(lines: readonly string[]): boolean {
  return lines.some(
    (line) =>
      line.startsWith("Binary files") || line.startsWith("GIT binary patch"),
  );
}

function blockHunks(lines: readonly string[]): DiffHunk[] {
  if (isBinaryBlock(lines)) return [];
  const file = blockFilePath(lines);
  if (file === null || isIgnoredFile(file)) return [];

  const hunks: DiffHunk[] = [];
  let header: string | null = null;
  let body: string[] = [];
  const flush = () => {
    if (header === null) return;
    const clipped = clipToLineBoundary(body.join("\n"), MAX_HUNK_CHARS);
    hunks.push({
      file,
      header,
      body: clipped.clipped
        ? `${clipped.text}${TRUNCATION_MARKER}`
        : clipped.text,
    });
  };

  for (const line of lines) {
    if (line.startsWith("@@")) {
      flush();
      header = line.trim();
      body = [];
      continue;
    }
    if (header !== null) body.push(line);
  }
  flush();
  return hunks;
}

export function splitDiffIntoHunks(diff: string): DiffHunk[] {
  const lines = diff.split("\n");
  const hunks: DiffHunk[] = [];
  let block: string[] | null = null;

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      if (block !== null) hunks.push(...blockHunks(block));
      block = [];
      continue;
    }
    if (block !== null) block.push(line);
  }
  if (block !== null) hunks.push(...blockHunks(block));
  return hunks;
}
