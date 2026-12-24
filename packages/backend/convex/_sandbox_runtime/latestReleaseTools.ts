/**
 * Bash helpers that keep a snapshot's GitHub-released tools on the latest
 * release. A build compares versions instead of asking "is it there?", because
 * a build starts from the previous image and would keep an old copy forever.
 *
 * An install that fails keeps the copy the image already has. The step fails
 * only when the tool is missing altogether.
 */
const GITHUB_RELEASE_CURL =
  "curl -fSL --http1.1 --retry 5 --retry-delay 5 --retry-all-errors";

const GITHUB_RELEASE_DOWNLOAD_FUNCTION = `github_release_download() {
  local repo="$1" tag="$2" asset="$3" output="$4" asset_url
  ${GITHUB_RELEASE_CURL} -o "$output" "https://github.com/$repo/releases/download/$tag/$asset" && return 0
  echo "Direct GitHub release download failed; retrying through release asset API"
  asset_url=$(${GITHUB_RELEASE_CURL} "https://api.github.com/repos/$repo/releases/tags/$tag" | jq -r --arg asset "$asset" '.assets[] | select(.name == $asset) | .url' | head -n 1)
  [ -n "$asset_url" ] && [ "$asset_url" != "null" ] || return 1
  ${GITHUB_RELEASE_CURL} -H "Accept: application/octet-stream" -H "X-GitHub-Api-Version: 2022-11-28" -o "$output" "$asset_url"
}`;

/**
 * `releases/latest` redirects to the tag, which avoids the API rate limit.
 * code-server reads its package.json because `code-server --version` writes a
 * config file on first run.
 */
const LATEST_RELEASE_FUNCTIONS = `github_latest_tag() {
  curl -fsS --http1.1 --max-time 20 --retry 3 --retry-all-errors -o /dev/null -w '%{redirect_url}' "https://github.com/$1/releases/latest" | sed -n 's|.*/releases/tag/||p'
}
eva_tool_version() {
  command -v "$1" >/dev/null 2>&1 || return 1
  if [ "$1" = code-server ]; then
    node -p "require('/usr/lib/code-server/package.json').version" 2>/dev/null
  else
    "$1" --version 2>/dev/null | grep -oE '[0-9]+\\.[0-9]+\\.[0-9]+' | head -n 1
  fi
}
eva_release_asset() {
  case "$1" in
    gh) echo "gh_$2_linux_amd64.tar.gz" ;;
    rg) echo "ripgrep-$2-x86_64-unknown-linux-musl.tar.gz" ;;
    fd) echo "fd-v$2-x86_64-unknown-linux-musl.tar.gz" ;;
    git-lfs) echo "git-lfs-linux-amd64-v$2.tar.gz" ;;
    code-server) if [ "$(eva_pkg_file_ext)" = deb ]; then echo "code-server_$2_amd64.deb"; else echo "code-server-$2-amd64.rpm"; fi ;;
    *) return 1 ;;
  esac
}
eva_install_release() {
  local tool="$1" repo="$2" tag="$3" asset dir bin rc=1
  asset=$(eva_release_asset "$tool" "\${tag#v}") || return 1
  dir=$(mktemp -d)
  if github_release_download "$repo" "$tag" "$asset" "$dir/$asset"; then
    case "$asset" in
      *.tar.gz)
        tar -xzf "$dir/$asset" -C "$dir" && bin=$(find "$dir" -type f -name "$tool" -perm -u+x | head -n 1) && [ -n "$bin" ] && sudo install -m 0755 "$bin" "/usr/local/bin/$tool" && rc=0 ;;
      *) eva_pkg_install_file "$dir/$asset" && rc=0 ;;
    esac
  fi
  rm -rf "$dir"
  hash -r
  return $rc
}
eva_ensure_latest_release() {
  local tool="$1" repo="$2" tag current
  tag=$(github_latest_tag "$repo")
  current=$(eva_tool_version "$tool")
  if [ -n "$tag" ] && [ "$current" != "\${tag#v}" ]; then
    eva_install_release "$tool" "$repo" "$tag" || echo "SEEDRUN-WARN:$tool-update"
  fi
  command -v "$tool" >/dev/null 2>&1
}`;

export const LATEST_RELEASE_TOOLS_SCRIPT = [
  GITHUB_RELEASE_DOWNLOAD_FUNCTION,
  LATEST_RELEASE_FUNCTIONS,
].join("\n");
