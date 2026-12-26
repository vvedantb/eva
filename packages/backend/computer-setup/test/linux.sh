#!/bin/bash
# Runs the real Linux setup on this computer, against a fake Eva. It checks that
# Eva starts, holds sleep off, and leaves nothing but Docker after a removal.
set -euo pipefail
server="$(dirname "$0")/fakeEva.ts"
address=$(hostname -I | cut -d' ' -f1)
site="http://$address:8787"

state() { curl -fsS "$site/state"; }
starts() { state | jq '.starts | length'; }
wait_until() {
  for _ in $(seq 60); do
    if eval "$2" >/dev/null 2>&1; then echo "OK: $1"; return; fi
    sleep 2
  done
  echo "Not in time: $1"; state; sudo docker ps -a; sudo docker logs --tail 30 eva; systemctl status eva-awake --no-pager
  exit 1
}

bun "$server" "$address" &
trap 'kill %1' EXIT
wait_until 'the fake Eva answers' state

bash -c "set -o pipefail; $(bun "$server" "$address" command unix)"
wait_until 'the runner starts and reaches Docker' '[ "$(starts)" = 1 ]'
[ "$(state | jq -r '.starts[0]')" = '?docker=200&eva=true' ]
[ "$(state | jq -r '[.progress[] | fromjson | .step] | join(",")')" = docker,connect ]
systemd-inhibit --list --no-pager | grep Eva

bash -c "set -o pipefail; $(bun "$server" "$address" command unix)"
wait_until 'the setup can run again' '[ "$(starts)" = 2 ]'

if bash -c "set -o pipefail; $(bun "$server" "$address" command unix b)"; then
  echo 'A second link replaced the first'; exit 1
fi
state | grep -q 'already in Eva'

curl -fsS -X POST "$site/remove"
wait_until 'the service is gone after the removal' '[ ! -e /etc/systemd/system/eva-awake.service ] && [ ! -e /var/lib/eva ]'
