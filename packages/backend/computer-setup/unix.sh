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
profile=/etc/apparmor.d/eva-chat
[ ! -e "$profile" ] || { apparmor_parser -R "$profile"; rm -f "$profile"; }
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

# Ubuntu lets a program make namespaces only with a profile that allows it. The
# Docker in a chat needs them. The connector uses the profile when it sees the file.
allow_docker_in_chats() {
  [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ] || return 0
  printf 'abi <abi/4.0>,\nprofile eva-chat flags=(unconfined) {\n  userns,\n}\n' | as_root tee /etc/apparmor.d/eva-chat >/dev/null
  if as_root apparmor_parser -r /etc/apparmor.d/eva-chat; then as_root touch /var/lib/eva/apparmor; fi
}

# The same for a Mac, as the person and not as root. The Mac still sleeps when
# its lid closes: only an administrator can change that.
stay_awake_mac() {
  agent=dev.eva.awake
  plist="$HOME/Library/LaunchAgents/$agent.plist"
  cat >"$mac_folder/awake.new" <<'AWAKE'
folder="$HOME/Library/Eva"
until [ -f "$folder/removed" ]; do
  # Each hold is longer than the wait, so that no gap lets the Mac sleep.
  if pmset -g batt | grep -q 'AC Power'; then caffeinate -is -t 30 & fi
  sleep 15
done
rm -rf "$folder" "$HOME/Library/LaunchAgents/dev.eva.awake.plist"
launchctl bootout "gui/$(id -u)/dev.eva.awake"
AWAKE
  # Not written in place, because the script of an earlier set-up can be running.
  mv "$mac_folder/awake.new" "$mac_folder/awake.sh"
  mkdir -p "$HOME/Library/LaunchAgents"
  cat >"$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$agent</string>
<key>ProgramArguments</key><array><string>/bin/sh</string><string>$mac_folder/awake.sh</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
PLIST
  # Without a signed-in desktop, as over SSH, it starts at the next sign-in.
  launchctl print "gui/$(id -u)/$agent" >/dev/null 2>&1 ||
    launchctl bootstrap "gui/$(id -u)" "$plist" >/dev/null 2>&1 || true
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
    mac_folder="$HOME/Library/Eva"
    mkdir -p "$mac_folder"
    mount="$mac_folder"
  else
    docker='as_root docker'
    command -v docker >/dev/null || curl -fsSL https://get.docker.com | as_root sh >/dev/null || fail 'Docker did not install.'
    if [ -d /run/systemd/system ]; then as_root systemctl enable --now docker >/dev/null 2>&1 || true; fi
    $docker info >/dev/null 2>&1 || fail 'Docker does not run. Start it, then run the command again.'
    as_root mkdir -p /var/lib/eva
    echo "${SUDO_UID:-$(id -u)}" | as_root tee /var/lib/eva/person >/dev/null
    mount=/var/lib/eva
    allow_docker_in_chats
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
  output=$($docker run -v "$mount:/eva" __RUN_ARGS__ 2>&1) || fail "The connector did not start. $output"
  # Another Eva can have ended its link just before this one was there.
  if [ "$(uname)" = Darwin ]; then
    rm -f "$mount/removed"
    stay_awake_mac
  else
    as_root rm -f "$mount/removed"
    if [ -d /run/systemd/system ]; then stay_awake; fi
  fi
  echo 'Done. Eva shows this computer as Online after some minutes.'
}

main
