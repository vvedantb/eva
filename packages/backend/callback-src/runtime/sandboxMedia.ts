export function mediaCandidateRoots(
  workDir: string,
  rootDirectory: string | null | undefined,
): string[] {
  const roots = [workDir];
  const trimmed = rootDirectory?.trim() ?? "";
  if (
    trimmed.length > 0 &&
    trimmed !== "." &&
    !trimmed.startsWith("/") &&
    !trimmed.includes("..")
  ) {
    const appRoot = `${workDir}/${trimmed.replace(/\/+$/, "")}`;
    if (appRoot !== workDir) {
      roots.push(appRoot);
    }
  }
  return roots;
}

/**
 * The folders that are their own mount in `/proc/self/mountinfo`. In a chat that
 * works in a person's own folder, only those hold no files of that person.
 */
export function mountedDirs(dirs: string[], mountInfo: string): string[] {
  const mounts = new Set(
    mountInfo.split("\n").map((line) => line.split(" ")[4]),
  );
  return dirs.filter((dir) => mounts.has(dir));
}

export function mediaSearchDirs(
  workDir: string,
  rootDirectory: string | null | undefined,
): { recordings: string[]; screenshots: string[] } {
  const roots = mediaCandidateRoots(workDir, rootDirectory);
  return {
    recordings: roots.map((root) => `${root}/recordings`),
    screenshots: roots.map((root) => `${root}/screenshots`),
  };
}
