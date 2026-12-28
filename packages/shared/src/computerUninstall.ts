const WINDOWS = "wsl -d Eva -u root touch /eva/removed";

const UNIX = [
  "d=docker",
  '$d info >/dev/null 2>&1 || d="sudo docker"',
  "for c in $($d ps -aqf name=^/eva-link-; $d ps -aqf label=eva.computer); do $d rm -fv $c; done",
  "for v in $($d volume ls -qf label=eva.computer); do $d volume rm $v; done",
  "for n in $($d network ls -qf label=eva.computer); do $d network rm $n; done",
  'for i in $($d images --format "{{.Repository}}:{{.Tag}}" "eva-chat-*"); do $d rmi -f $i; done',
  "[ ! -d /var/lib/eva ] || sudo touch /var/lib/eva/removed",
  '[ ! -d "$HOME/Library/Eva" ] || touch "$HOME/Library/Eva/removed"',
].join("; ");

/**
 * Removes every Eva from a computer without help from Eva. The programs that
 * the set-up left there see the `removed` file and undo the rest.
 */
export function uninstallCommand(platform: string): string {
  return platform.startsWith("Windows") ? WINDOWS : `sh -c '${UNIX}'`;
}
