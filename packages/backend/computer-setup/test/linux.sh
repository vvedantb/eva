#!/bin/bash
# Runs the real Linux setup on this computer, against three fake Evas. It checks
# that Eva starts, holds sleep off, that a second Eva does not disturb the first,
# and that nothing but Docker is left after the last removal, or after the
# uninstall command that works without Eva.
set -euo pipefail
server="$(dirname "$0")/fakeEva.ts"
address=$(hostname -I | cut -d' ' -f1)
one=8787
two=8788
three=8789

state() { curl -fsS "http://$address:$1/state"; }
starts() { state "$1" | jq .starts; }
remove_link() { curl -fsS -X POST "http://$address:$1/remove"; }
connectors() { sudo docker ps --filter name=^/eva-link- --format '{{.Names}}' | wc -l; }
setup() { bash -c "set -o pipefail; $(FAKE_EVA_PORT=$1 bun "$server" "$address" command unix "${2:-a}")"; }
wait_until() {
  for _ in $(seq 60); do
    if eval "$2" >/dev/null 2>&1; then echo "OK: $1"; return; fi
    sleep 2
  done
  echo "Not in time: $1"; state $one; state $two; sudo ls /var/lib/eva; sudo docker ps -a
  for name in $(sudo docker ps -aq); do sudo docker logs --tail 30 "$name"; done
  systemctl status eva-awake --no-pager
  exit 1
}

for eva in $one $two $three; do FAKE_EVA_PORT=$eva bun "$server" "$address" & done
trap 'kill %1 %2 %3' EXIT
wait_until 'the fake Evas answer' "state $one && state $two && state $three"

setup $one
wait_until 'the connector starts and reaches Docker' "[ \$(starts $one) = 1 ]"
[ "$(state $one | jq -r '[.progress[] | fromjson | .step] | join(",")')" = docker,connect ]
systemd-inhibit --list --no-pager | grep Eva

setup $one
wait_until 'the setup can run again' "[ \$(starts $one) = 2 ]"

if setup $one b; then echo 'A second link to one Eva replaced the first'; exit 1; fi
state $one | grep -q 'already linked'

setup $two
wait_until 'the connector of another Eva starts' "[ \$(starts $two) = 1 ]"
[ "$(starts $one)" = 2 ] && [ "$(connectors)" = 2 ]
[ -e /etc/apparmor.d/eva-chat ] && sudo test -e /var/lib/eva/apparmor
[ "$(sudo cat /var/lib/eva/person)" = "$(id -u)" ]

remove_link $one
wait_until 'only the connector of the other Eva is left' '[ "$(connectors)" = 1 ]'
sleep 15
systemctl is-active eva-awake
sudo test -e /var/lib/eva

remove_link $two
wait_until 'the service is gone after the last removal' '[ ! -e /etc/systemd/system/eva-awake.service ] && [ ! -e /var/lib/eva ] && [ ! -e /etc/apparmor.d/eva-chat ]'
[ "$(connectors)" = 0 ]

setup $three
wait_until 'the connector runs after a new set-up' "[ \$(starts $three) = 1 ]"
sudo docker network create --label eva.computer=x eva-chat-test >/dev/null
sudo docker volume create --label eva.computer=x eva-chat-test >/dev/null
sudo docker run -d --name eva-chat-test --label eva.computer=x --network eva-chat-test node:24-slim sleep infinity >/dev/null
sudo docker tag node:24-slim eva-chat-test:1
sudo docker tag node:24-slim eva-chatbot:1
sudo docker run -d --name neva-link-proxy node:24-slim sleep infinity >/dev/null
bash -c "$(bun "$server" "$address" uninstall unix)"
wait_until 'the uninstall command removes the service' '[ ! -e /etc/systemd/system/eva-awake.service ] && [ ! -e /var/lib/eva ]'
[ "$(connectors)" = 0 ]
[ -z "$(sudo docker ps -aq --filter label=eva.computer)$(sudo docker network ls -q --filter label=eva.computer)$(sudo docker volume ls -q --filter label=eva.computer)$(sudo docker images -q 'eva-chat-*')" ]
[ "$(sudo docker ps -q --filter name=neva-link-proxy | wc -l)" = 1 ]
sudo docker image inspect eva-chatbot:1 >/dev/null
