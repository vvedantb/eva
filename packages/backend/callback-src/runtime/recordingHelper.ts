import { chmodSync, rmSync, writeFileSync } from "fs";
import { RECORDING_HELPER_PATH } from "@eva/shared/recordingChapters";
import { log } from "../utils.js";

/**
 * Wraps `agent-browser record` and writes one JSON line per chapter beside the
 * video. A check can only be an `agent-browser wait` on the page, so a pass
 * mark always means that the page showed what the chapter says.
 */
export const RECORDING_HELPER_SCRIPT = `#!/usr/bin/env bash
set -u
STATE="\${EVA_RECORD_STATE:-/tmp/eva-record.state}"

fail() {
  echo "eva-record: $1" >&2
  exit 2
}

# The wall clock of a sandbox can jump by a second; the uptime counter cannot.
uptime_ms() {
  read -r UPTIME _ < /proc/uptime
  echo "$(( 10#\${UPTIME/./} * 10 ))"
}

load_recording() {
  [ -f "$STATE" ] || fail "no recording is running. Run: eva-record start /absolute/path.webm"
  { read -r STARTED_MS; read -r VIDEO; } < "$STATE"
}

add_chapter() {
  jq -cn --argjson ms "$(( $(uptime_ms) - STARTED_MS ))" --arg title "$1" --arg result "$2" \\
    '{at: ($ms / 1000), title: $title} + (if $result == "" then {} else {result: $result} end)' \\
    >> "\${VIDEO%.*}.chapters.jsonl"
}

COMMAND="\${1:-}"
[ $# -gt 0 ] && shift
case "$COMMAND" in
  start)
    VIDEO="\${1:-}"
    case "$VIDEO" in /*.webm|/*.mp4) ;; *) fail "start needs an absolute .webm or .mp4 path" ;; esac
    shift
    rm -f "\${VIDEO%.*}.chapters.jsonl" "$STATE"
    agent-browser record start "$VIDEO" --cursor "$@" || exit $?
    printf '%s\\n%s\\n' "$(uptime_ms)" "$VIDEO" > "$STATE"
    ;;
  step)
    [ -n "\${1:-}" ] || fail "step needs a title"
    load_recording
    add_chapter "$1" ""
    ;;
  check)
    [ -n "\${1:-}" ] || fail "check needs a title"
    TITLE="$1"
    shift
    case "\${1:-}" in
      "") fail "check needs what to wait for, e.g. --text 'Saved'" ;;
      *[!0-9]*) ;;
      *) fail "a delay is not a check. Wait for something on the page, e.g. --text 'Saved'" ;;
    esac
    load_recording
    if agent-browser wait --timeout 5000 "$@"; then
      add_chapter "$TITLE" passed
    else
      add_chapter "$TITLE" failed
      exit 1
    fi
    ;;
  stop)
    rm -f "$STATE"
    agent-browser record stop
    ;;
  *)
    fail "use start, step, check or stop"
    ;;
esac
`;

export function installRecordingHelper(): void {
  try {
    rmSync(RECORDING_HELPER_PATH, { force: true });
    writeFileSync(RECORDING_HELPER_PATH, RECORDING_HELPER_SCRIPT);
    chmodSync(RECORDING_HELPER_PATH, 0o755);
  } catch (err) {
    log(`[recording-helper] install failed: ${String(err)}`);
  }
}
