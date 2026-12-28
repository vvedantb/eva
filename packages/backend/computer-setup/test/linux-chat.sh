#!/bin/bash
# Sets this computer up with the real script, then runs a real chat with its own
# Docker there, in a container like that of the connector.
set -euo pipefail
server="$(dirname "$0")/fakeEva.ts"
address=$(hostname -I | cut -d' ' -f1)
bun "$server" "$address" &
trap 'kill %1' EXIT
until curl -fsS "http://$address:8787/state" >/dev/null 2>&1; do sleep 1; done
bash -c "set -o pipefail; $(bun "$server" "$address" command unix)"
sudo docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v /var/lib/eva:/eva -v "$PWD/chat-tests.mjs:/chat-tests.mjs" \
  -e EVA_SITE=https://eva-contract.example node:24-slim node /chat-tests.mjs computer docker lifecycle control
