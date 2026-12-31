const CLEAN_MOUNTS = `# WSL puts this Linux on top of the file system that it started from. The open /proc
# and /sys of that one stay below, where nobody sees them. The kernel lets a program
# in a container mount a new /proc only when its own is open, and it counts the hidden
# one too. So this starts a program without the hidden file systems.
my ($umount, $setns) = qx(uname -m) =~ /aarch64/ ? (39, 268) : (166, 308);
my ($root, $empty) = ("/", "");
open(my $self, "<", "/proc/self/ns/mnt") or die "ns: $!";
sub to_root { syscall($setns, fileno($self), 0x20000) == 0 or die "setns: $!" }

my $copy = syscall(428, -100, $root, 0x88001);
die "open_tree: $!" if $copy < 0;
for (1 .. 9) { last if syscall($umount, $root, 2) != 0; to_root(); }
if (open(my $hidden, "<", "/proc/self/mountinfo")) {
  my @paths = map { (split / /)[4] } <$hidden>;
  close $hidden;
  for my $path (reverse @paths) { syscall($umount, $path, 2) if $path ne $root; }
}
syscall(429, $copy, $empty, -100, $root, 4) == 0 or die "move_mount: $!";
to_root();
exec @ARGV or die "exec: $!";
`;

const RUN = `#!/bin/sh
# Only a keep-running.ps1 that can shrink the disk file of this Linux gives its size.
if [ -n "$1" ]; then echo "$1" >/eva/disk-size; else rm -f /eva/disk-size; fi
rm -f /eva/shrink

# A chat that controls the computer starts Windows programs through this socket. WSL
# reads wsl.conf only when this Linux starts, so after a change it starts again, once.
if [ -S "$WSL_INTEROP" ]; then
  echo "$WSL_INTEROP" >/eva/interop
  rm -f /eva/started-again
else
  rm -f /eva/interop
  [ -f /eva/started-again ] || { touch /eva/started-again; sync; reboot -f; }
fi

start() { rm -f /var/run/docker.pid; "$@" >/var/log/dockerd.log 2>&1 & }

start unshare -m perl /usr/local/bin/eva-clean-mounts dockerd
until docker info >/dev/null 2>&1; do
  # Better a start as before, without Docker in chats, than no Docker at all.
  kill -0 $! 2>/dev/null || { cp /var/log/dockerd.log /var/log/dockerd-clean.log; start dockerd; break; }
  sleep 1
done
while kill -0 $! 2>/dev/null; do
  [ -f /eva/removed ] && exit 42
  [ -f /eva/shrink ] && { kill "$(cat /var/run/docker.pid)"; wait; exit 43; }
  sleep 5
done
exit 1
`;

/**
 * Prepares Eva's own Linux on Windows to run Docker. The set-up does this, and the
 * connector on a computer whose set-up was before the last change here. A script can
 * be in use, so a new one takes the place of the old one whole, and only when it differs:
 * the connector compares their times with the start of Docker.
 */
export const WSL_LINUX = `for tool in dockerd docker perl; do
  command -v $tool >/dev/null || { apk add --no-cache docker-engine docker-cli perl >/dev/null; break; }
done
# Only a program with the socket of WSL can start Windows programs. A chat does not see it.
printf '[interop]\nenabled=true\nappendWindowsPath=false\n' >/etc/wsl.conf.new
cat >/usr/local/bin/eva-clean-mounts.new <<'CLEAN'
${CLEAN_MOUNTS}CLEAN
# WSL stops a distribution with no process, so this one stays in the foreground.
cat >/usr/local/bin/eva-run.new <<'RUN'
${RUN}RUN
chmod +x /usr/local/bin/eva-run.new
for file in /usr/local/bin/eva-clean-mounts /usr/local/bin/eva-run /etc/wsl.conf; do
  if cmp -s $file.new $file; then rm $file.new; else mv $file.new $file; fi
done
`;
