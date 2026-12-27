# Links a macOS or Linux computer to Eva. Safe to run again.
set -eu
site='__SITE__'
token='__TOKEN__'
step=docker

report() {
  problem=$(printf '%s' "${1:-}" | tail -c 400 | tr '\n\t' '  ' | tr -cd '[:print:]' | tr -d '"\\')
  curl -fsS -m 10 -X POST "$site/computer/progress" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' \
    -d "{\"name\":\"$(hostname | tr -d '"\\')\",\"step\":\"$step\",\"problem\":\"$problem\"}" >/dev/null 2>&1 || true
}
fail() { report "$1"; echo "$1" >&2; exit 1; }

as_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }

# Holds sleep off while the computer is plugged in, until the person removes it
# in Eva. Then the service deletes itself.
stay_awake() {
  as_root tee /var/lib/eva/awake.sh >/dev/null <<'AWAKE'
# The battery of a wireless mouse also shows here, with the scope "Device".
plugged_in() {
  for supply in /sys/class/power_supply/*; do
    grep -qs Device "$supply/scope" && continue
    grep -qs Discharging "$supply/status" && return 1
  done
  return 0
}
removed() { [ -f /var/lib/eva/removed ]; }
if [ "${1:-}" = hold ]; then
  while plugged_in && ! removed; do sleep 10; done
  exit
fi
until removed; do
  if plugged_in; then
    systemd-inhibit --what=sleep:idle:handle-lid-switch --who=Eva --why='Eva runs chats here' sh "$0" hold
  else
    sleep 10
  fi
done
systemctl disable eva-awake
rm -rf /var/lib/eva /etc/systemd/system/eva-awake.service
AWAKE
  as_root tee /etc/systemd/system/eva-awake.service >/dev/null <<'UNIT'
[Unit]
Description=Keeps this computer awake for Eva
[Service]
ExecStart=/bin/sh /var/lib/eva/awake.sh
[Install]
WantedBy=multi-user.target
UNIT
  as_root systemctl daemon-reload
  as_root systemctl enable --now eva-awake >/dev/null 2>&1 || true
}

# In a function, so that no step can read the rest of this script as its input.
main() {
  echo '- Installing Docker'
  report
  if [ "$(uname)" = Darwin ]; then
    docker=docker
    if ! docker info >/dev/null 2>&1; then
      open -a Docker 2>/dev/null || {
        echo '  Install Docker Desktop from the page that opens. The setup continues by itself.'
        open https://docs.docker.com/desktop/setup/install/mac-install/
      }
      # Eva shows a set-up without news as stopped, and this one waits for a person.
      until docker info >/dev/null 2>&1; do report; sleep 15; done
    fi
    mount=
  else
    docker='as_root docker'
    command -v docker >/dev/null || curl -fsSL https://get.docker.com | as_root sh >/dev/null || fail 'Docker did not install.'
    if [ -d /run/systemd/system ]; then as_root systemctl enable --now docker >/dev/null 2>&1 || true; fi
    $docker info >/dev/null 2>&1 || fail 'Docker does not run. Start it, then run the command again.'
    as_root mkdir -p /var/lib/eva
    mount='-v /var/lib/eva:/eva'
  fi

  # The connector had this name before a computer could be linked to several Evas.
  $docker inspect eva -f '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -qx 'EVA_SITE=__SITE__' && $docker rename eva __CONNECTOR__ || true
  linked=$($docker inspect __CONNECTOR__ -f '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^EVA_TOKEN=//p')
  [ -z "$linked" ] || [ "$linked" = "$token" ] ||
    fail 'This computer is already linked to this Eva. Remove it there, wait a minute, then run this command again.'

  step=connect
  echo '- Connecting to Eva'
  report
  $docker rm -f __CONNECTOR__ >/dev/null 2>&1 || true
  output=$($docker run $mount __RUN_ARGS__ 2>&1) || fail "The connector did not start. $output"
  # Another Eva can have ended its link just before this one was there.
  [ -z "$mount" ] || as_root rm -f /var/lib/eva/removed
  if [ -d /run/systemd/system ]; then stay_awake; fi
  echo 'Done. Eva shows this computer as Online after some minutes.'
}

main
