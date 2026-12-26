import type { OwnFolder } from "@eva/shared/computerProtocol";
import { OWN_FOLDER_MARKER } from "@eva/shared/ownFolder";

const REPO_DIR = "/tmp/repo";
const USER = "vercel-sandbox";
const MAX_PACKAGES = 500;
const OVERLAY_LINE = "overlay:";

export type Mount =
  | { Type: "bind"; Source: string; Target: string }
  | { Type: "volume"; Target: string };

const shellQuote = (text: string) => `'${text.replace(/'/g, "'\\''")}'`;

const isWindowsPath = (path: string) => /^[a-z]:[\\/]/i.test(path);

function mountSource(path: string, windowsDrives: string): string {
  if (!isWindowsPath(path)) return path;
  return `${windowsDrives}/${path[0]?.toLowerCase()}/${path.slice(3).replace(/\\/g, "/")}`;
}

/**
 * The folder itself, and a volume over each part that must not be shared: a
 * package installed on macOS or Windows does not run in the container.
 */
export function ownFolderMounts(
  folder: OwnFolder,
  windowsDrives: string,
  overlays: string[],
): Mount[] {
  return [
    { Type: "bind", Source: mountSource(folder.path, windowsDrives), Target: REPO_DIR },
    ...overlays.map((path): Mount => ({ Type: "volume", Target: `${REPO_DIR}/${path}` })),
  ];
}

/**
 * Fails unless the folder is the top of a clone of the app's repository. Then
 * prints the parts that need a volume. It makes the missing ones with the
 * folder's owner, because Docker would make them for root.
 */
export function lookAtFolderScript({ path, repo }: OwnFolder): string {
  const pattern = `[/:]${repo.replace(/[.+]/g, "\\$&")}(\\.git)?/?[[:space:]]`;
  return `
fail() { echo "$1"; exit 1; }
cd ${REPO_DIR} || exit 1
path=${shellQuote(path)}
repo=${shellQuote(repo)}
[ -f .git ] && fail "$path is a Git worktree. Choose the main folder of the repository."
[ -d .git ] || fail "$path is not the top folder of a Git repository."
git config --global --add safe.directory '*'
git remote -v | grep -qiE ${shellQuote(pattern)} || fail "$path is not a clone of $repo."
owned() { mkdir -p "$1" && chown --reference=. "$1" 2>/dev/null; echo "${OVERLAY_LINE}$1"; }
packages=$(git -c core.quotePath=false ls-files --cached --others --exclude-standard -- package.json '*/package.json' ':(exclude,glob)**/node_modules/**')
[ "$(echo "$packages" | wc -l)" -gt ${MAX_PACKAGES} ] && fail "$path has more than ${MAX_PACKAGES} packages. Choose Fresh copy."
echo "$packages" | while IFS= read -r file; do [ -f "$file" ] && owned "$(dirname "$file")/node_modules"; done
for dir in .venv venv; do [ -d "$dir" ] && owned "$dir"; done
for dir in recordings screenshots; do [ -z "$(ls -A "$dir" 2>/dev/null)" ] && owned "$dir"; done
exit 0`;
}

export function readFolderLook(output: string): string[] {
  return output
    .split("\n")
    .filter((line) => line.startsWith(OVERLAY_LINE))
    .map((line) => line.slice(OVERLAY_LINE.length).replace(/^\.\//, ""));
}

/**
 * Marks the container, so that nothing in it commits or pushes by itself, and
 * gives its user the folder owner's id when only that person can write. Files
 * on a Windows drive all belong to root, which Git refuses without the setting.
 */
export function setUpFolderScript({ path }: OwnFolder, mounts: Mount[]): string {
  const volumes = mounts.flatMap(({ Type, Target }) =>
    Type === "volume" ? [shellQuote(Target)] : [],
  );
  return `
set -e
touch ${OWN_FOLDER_MARKER}
git config --system --add safe.directory ${REPO_DIR}
writable() { sudo -u ${USER} test -w ${REPO_DIR} && sudo -u ${USER} test -w ${REPO_DIR}/.git; }
if ! writable; then
  old=$(id -u ${USER}); new=$(stat -c %u ${REPO_DIR})
  if [ "$new" != 0 ]; then
    usermod -o -u "$new" ${USER}
    find / -xdev -user "$old" -exec chown -h "$new" {} +
  fi
  writable || { echo ${shellQuote(`Eva cannot write in ${path}. Check who owns the folder.`)}; exit 1; }
fi
${volumes.length > 0 ? `chown ${USER}: ${volumes.join(" ")}` : ""}
${isWindowsPath(path) ? "git config --system core.autocrlf true" : ""}`;
}
