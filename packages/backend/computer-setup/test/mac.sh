#!/bin/bash
# Runs the real Mac setup on this computer, against a fake Eva and a stand-in for
# Docker, because the Macs of GitHub cannot run it. It checks that the Mac stays
# awake, and that nothing is left after the uninstall command. It leaves the same
# file as the last removal.
set -euo pipefail
server="$(dirname "$0")/fakeEva.ts"
address=127.0.0.1
folder="$HOME/Library/Eva"
plist="$HOME/Library/LaunchAgents/dev.eva.awake.plist"
agent="gui/$(id -u)/dev.eva.awake"

bin=$(mktemp -d)
export FAKE_DOCKER_LOG="$bin/log"
cat >"$bin/docker" <<'DOCKER'
#!/bin/sh
echo "$*" >>"$FAKE_DOCKER_LOG"
[ "$1" != inspect ]
DOCKER
chmod +x "$bin/docker"
export PATH="$bin:$PATH"

setup() { bash -c "set -o pipefail; $(bun "$server" "$address" command unix)"; }
wait_until() {
  for _ in $(seq 60); do
    if eval "$2" >/dev/null 2>&1; then echo "OK: $1"; return; fi
    sleep 1
  done
  echo "Not in time: $1"; pmset -g batt; pmset -g assertions; launchctl print "$agent"; ls -la "$folder"
  exit 1
}

bun "$server" "$address" &
trap 'kill %1' EXIT
wait_until 'the fake Eva answers' "curl -fsS http://$address:8787/state"

setup
grep -q -- "run -v $folder:/eva -d --name eva-link-" "$FAKE_DOCKER_LOG"
wait_until 'Eva holds sleep off' "pmset -g assertions | grep -q 'caffeinate.*PreventSystemSleep'"
setup
wait_until 'the agent still runs after a second setup' "launchctl print $agent"
[ ! -e "$folder/removed" ]

bash -c "$(bun "$server" "$address" uninstall unix)"
wait_until 'nothing is left after the uninstall command' "[ ! -e $folder ] && [ ! -e $plist ] && ! launchctl print $agent"
wait_until 'the Mac can sleep again' "! pmset -g assertions | grep -q caffeinate"
