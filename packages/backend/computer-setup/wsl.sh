# The Linux side of a Windows computer. Runs as root in Eva's own Alpine.
set -eu
__WSL_LINUX__
mkdir -p /eva
rm -f /eva/removed

# Linux programs in this distribution cannot start Windows programs.
cat >/etc/wsl.conf <<'CONF'
[interop]
enabled=false
appendWindowsPath=false
CONF

# On a second run of the setup, Docker already runs.
started=
pgrep -x dockerd >/dev/null || { /usr/local/bin/eva-run >/dev/null 2>&1 & started=1; }
tries=0
until docker info >/dev/null 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { tail -n 3 /var/log/dockerd.log; exit 1; }
  sleep 1
done
# The connector had this name before a computer could be linked to several Evas.
docker inspect eva -f '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -qx 'EVA_SITE=__SITE__' && docker rename eva __CONNECTOR__ || true
linked=$(docker inspect __CONNECTOR__ -f '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^EVA_TOKEN=//p')
if [ -n "$linked" ] && [ "$linked" != '__TOKEN__' ]; then
  echo 'This computer is already linked to this Eva. Remove it there, wait a minute, then run this command again.'
  exit 1
fi
docker rm -f __CONNECTOR__ >/dev/null 2>&1 || true
docker run -v /eva:/eva __RUN_ARGS__ >/dev/null
# Another Eva can have ended its link just before this one was there.
rm -f /eva/removed

[ -z "$started" ] || { kill "$(cat /var/run/docker.pid)"; wait; }
