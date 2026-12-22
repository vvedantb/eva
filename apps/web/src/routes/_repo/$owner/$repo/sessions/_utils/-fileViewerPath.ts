
export interface FileBreadcrumbSegment {
  label: string;
  isFile: boolean;
}

function normalizeSlashes(path: string): string {
  return path.replace(/\\/g, "/");
}

function normalizeRoot(root: string | null): string | null {
  if (root === null) return null;
  const trimmed = normalizeSlashes(root).replace(/\/+$/, "");
  return trimmed === "" ? null : trimmed;
}

export function repoRelativeName(absPath: string, root: string | null): string {
  const path = normalizeSlashes(absPath);
  const base = normalizeRoot(root);
  if (base === null) return path;
  const prefix = `${base}/`;
  if (!path.startsWith(prefix)) return path;
  const relative = path.slice(prefix.length);
  return relative === "" ? path : relative;
}

export function fileBreadcrumbSegments(
  absPath: string,
  root: string | null,
): FileBreadcrumbSegment[] {
  const name = repoRelativeName(absPath, root);
  const labels = name.split("/").filter((segment) => segment !== "");
  return labels.map((label, index) => ({
    label,
    isFile: index === labels.length - 1,
  }));
}
