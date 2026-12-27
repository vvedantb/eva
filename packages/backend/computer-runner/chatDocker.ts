import { existsSync, readFileSync, readdirSync } from "node:fs";

/** Where the Docker in a chat keeps its images, containers and volumes. */
export const DOCKER_DATA = "/var/lib/eva-docker";

/** The same of the snapshot that the chat started from, read-only. */
export const SHARED_LAYERS = "/var/lib/eva-docker-layers";

/** Puts the two programs below at the places where the chat's image needs them. */
export const TOOLS = "/usr/local/lib/eva-docker";

const RUNC = `#!/bin/bash
# Stands before the real runc for the containers in a chat. The kernel lets a chat
# mount no new /proc or /sys, because the computer's settings in its own ones are
# closed. So these containers use the chat's own.
args=("$@")
for ((i = 0; i < $#; i++)); do
  case \${args[i]} in
    --bundle | -b) bundle=\${args[i + 1]} ;;
    create | run) at=\${at:-$((i + 1))} ;;
  esac
done
[ -n "$at" ] || exec /usr/bin/runc "$@"
spec=\${bundle:-.}/config.json
changed=$(jq -c '
  def own($path): {destination: $path, type: "bind", source: $path, options: ["rbind", "nosuid", "noexec", "nodev"]};
  .mounts |= map(if .type == "proc" then own("/proc") elif .type == "sysfs" then own("/sys") else . end)
  | .linux.maskedPaths = [] | .linux.readonlyPaths = []' "$spec") && printf %s "$changed" >"$spec"
exec /usr/bin/runc "\${args[@]:0:at}" --no-new-keyring "\${args[@]:at}"
`;

const SERVE = `#!/bin/bash
# The first process of a chat. Docker runs here without rights on the computer, and
# starts with the first program that connects to its usual socket, because most
# chats never use it. In a chat that has used it, it starts at once.
data=${DOCKER_DATA} run=/run/eva-docker

start() {
  exec 9>$run/lock
  flock 9
  [ ! -e $run/ready ] || return 0
  sudo -H -u vercel-sandbox env XDG_RUNTIME_DIR=$run PATH=${TOOLS}:/usr/sbin:/usr/bin:/sbin:/bin setsid sh -c '
    rm -rf $XDG_RUNTIME_DIR/kit
    rootlesskit --state-dir=$XDG_RUNTIME_DIR/kit --net=slirp4netns --mtu=65520 --port-driver=builtin \\
      --copy-up=/etc --copy-up=/run sh -c "rm -f /run/docker /run/containerd /run/xtables.lock; exec dockerd \\
        --data-root ${DOCKER_DATA} --host unix://$XDG_RUNTIME_DIR/docker.sock --host-gateway-ip 10.0.2.2 \\
        --storage-driver overlay2 --feature containerd-snapshotter=false"
    rm -f $XDG_RUNTIME_DIR/ready' </dev/null >/tmp/dockerd.log 2>&1 9>&- &
  until docker --host unix://$run/docker.sock info >/dev/null 2>&1; do
    kill -0 $! 2>/dev/null || return 1
    sleep 0.2
  done
  touch $run/ready
}

if [ "$1" = connect ]; then
  [ -e $run/ready ] || start || exit 1
  exec socat -t 86400 STDIO UNIX-CONNECT:$run/docker.sock
fi

stop() {
  pkill -TERM -x rootlesskit
  while pgrep -x rootlesskit >/dev/null; do sleep 0.2; done
  exit
}
trap stop TERM
rm -rf $run /var/run/docker.sock
install -d -o vercel-sandbox $run
[ -e /dev/net/tun ] || { mkdir -p /dev/net && mknod -m 666 /dev/net/tun c 10 200; }
[ ! -d $data/overlay2 ] || start &
socat UNIX-LISTEN:/var/run/docker.sock,fork,mode=666 EXEC:"${TOOLS}/serve connect" &
while :; do wait; sleep 1; done
`;

const PACKAGES = [
  "docker-ce docker-ce-cli docker-ce-rootless-extras docker-compose-plugin docker-buildx-plugin",
  "iptables libcap2-bin slirp4netns socat uidmap",
];

const write = (name: string, content: string) =>
  `echo ${Buffer.from(content).toString("base64")} | base64 -d > ${TOOLS}/${name}`;

/**
 * Lines of the chat image. \`newuidmap\` works in a container only when it stays
 * the normal user, so it gets one capability instead of its setuid bit.
 */
export const INSTALL_DOCKER = `
RUN curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc \\
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian trixie stable" > /etc/apt/sources.list.d/docker.list \\
 && apt-get update && apt-get install -y --no-install-recommends ${PACKAGES.join(" ")} && rm -rf /var/lib/apt/lists/* \\
 && chmod u-s /usr/bin/newuidmap /usr/bin/newgidmap && setcap cap_setuid+ep /usr/bin/newuidmap && setcap cap_setgid+ep /usr/bin/newgidmap \\
 && install -d ${TOOLS} && install -d -o vercel-sandbox -g vercel-sandbox ${DOCKER_DATA}
RUN ${write("runc", RUNC)} && ${write("serve", SERVE)} && chmod 755 ${TOOLS}/*`;

/** A chat from an image without Docker only waits. */
export const CHAT_COMMAND = ["sh", "-c", `[ ! -x ${TOOLS}/serve ] || exec ${TOOLS}/serve; exec sleep infinity`];

const SECCOMP = JSON.stringify({
  defaultAction: "SCMP_ACT_ALLOW",
  archMap: [
    { architecture: "SCMP_ARCH_X86_64", subArchitectures: ["SCMP_ARCH_X86", "SCMP_ARCH_X32"] },
    { architecture: "SCMP_ARCH_AARCH64", subArchitectures: ["SCMP_ARCH_ARM"] },
  ],
  syscalls: [
    {
      names: [
        "acct add_key bpf clock_adjtime clock_settime create_module delete_module finit_module",
        "get_kernel_syms init_module io_uring_enter io_uring_register io_uring_setup ioperm iopl",
        "kexec_file_load kexec_load keyctl lookup_dcookie nfsservctl open_by_handle_at perf_event_open",
        "query_module quotactl quotactl_fd reboot request_key settimeofday stime swapoff swapon sysfs",
        "_sysctl syslog uselib userfaultfd ustat vhangup vm86 vm86old",
      ].flatMap((line) => line.split(" ")),
      action: "SCMP_ACT_ERRNO",
      errnoRet: 1,
    },
  ],
});

const NAMESPACES_NEED_PROFILE = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";
const SET_UP_LOADED_PROFILE = "/eva/apparmor";

function appArmorProfile(): string | null {
  const needed =
    existsSync(NAMESPACES_NEED_PROFILE) && readFileSync(NAMESPACES_NEED_PROFILE, "utf8").trim() === "1";
  if (!needed) return "unconfined";
  return existsSync(SET_UP_LOADED_PROFILE) ? "eva-chat" : null;
}

/**
 * What the container of a chat needs for its own Docker:
 *
 * - It may make namespaces and mounts. In a new namespace a program has rights only
 *   over what belongs to that namespace. The other calls that Docker forbids by
 *   default stay forbidden.
 * - Of the settings in /proc/sys only `net` opens, which belongs to the chat's own
 *   network.
 *
 * Ubuntu allows namespaces only with a profile, which the set-up loads. Where that
 * did not happen, a chat keeps the usual walls and has no Docker.
 */
export function dockerInChat(): object {
  const profile = appArmorProfile();
  if (profile === null) return {};
  const settings = readdirSync("/proc/sys").filter((name) => name !== "net");
  return {
    SecurityOpt: [`apparmor=${profile}`, `seccomp=${SECCOMP}`],
    DeviceCgroupRules: ["c 10:200 rwm"],
    ReadonlyPaths: [
      ...["bus", "fs", "irq", "sysrq-trigger"].map((name) => `/proc/${name}`),
      ...settings.map((name) => `/proc/sys/${name}`),
    ],
  };
}
