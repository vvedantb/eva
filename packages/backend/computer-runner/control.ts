import { COMPUTER_CONTAINER_LABEL } from "@eva/shared/computerProtocol";
import { runToEnd } from "./dockerApi";

const DISK_IN_THE_CHAT = "/computer";

/** eva-run writes here how to reach Windows from Eva's own Linux. */
export const INTEROP_FILE = "/eva/interop";

const FILE_WITH_USER_ID_OF_WHO_RAN_THE_SETUP = "/var/lib/eva/person";

const PC = `#!/bin/bash
# Runs a command on the computer below this chat, as the person who uses it. On Windows
# in PowerShell, on Linux in bash. Without a command it opens a shell there.
on_computer() { exec sudo nsenter --mount=${DISK_IN_THE_CHAT}/proc/1/ns/mnt -- "$@"; }

if [ -s ${DISK_IN_THE_CHAT}${INTEROP_FILE} ]; then
  if [ $# = 0 ]; then
    set -- -NoLogo
  else
    script=$(printf '%s\\n%s\\n%s\\n%s' \\
      '$ProgressPreference = "SilentlyContinue"; [Console]::OutputEncoding = $OutputEncoding = [Text.UTF8Encoding]::new($false); Set-Location ~' \\
      "$*" '$ok = $?' 'if ($LASTEXITCODE) { exit $LASTEXITCODE }; if (-not $ok) { exit 1 }' | base64 -w0)
    set -- -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "iex ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('$script')))"
  fi
  on_computer sh -c 'export WSL_INTEROP=$(cat ${INTEROP_FILE}); cd /mnt/c
    exec /mnt/?/Windows/System32/WindowsPowerShell/v1.0/powershell.exe "$@"' pc "$@"
fi

IFS=: read -r person _ _ _ _ home _ < <(awk -F: -v id="$(cat ${DISK_IN_THE_CHAT}${FILE_WITH_USER_ID_OF_WHO_RAN_THE_SETUP} 2>/dev/null)" \\
  'id == "" ? $3 >= 1000 && $3 < 60000 : $3 == id' ${DISK_IN_THE_CHAT}/etc/passwd; echo root:::::/root:)
set -- \${1:+-c "$*"}
stdio=--pipe; [ $# = 0 ] && stdio=--pty
on_computer systemd-run --quiet --collect --wait $stdio --uid="$person" --working-directory="$home" -- bash -l "$@"
`;

const INSTALL_PC = `echo ${Buffer.from(PC).toString("base64")} | base64 -d >/usr/local/bin/pc && chmod 755 /usr/local/bin/pc`;

/** Docker runs this as root in a new chat, before the agent. */
export const PREPARE_CONTROL = ["bash", "-c", INSTALL_PC];

/**
 * A chat that controls the computer has no walls: that is its purpose, and only the
 * owner can start one. It keeps its own processes, because Eva ends programs in a chat
 * by their name, and that must not reach another chat.
 */
export const CONTROL = { Privileged: true, Binds: [`/:${DISK_IN_THE_CHAT}`, "/mnt:/mnt"] };

/** Whether such a chat can run commands on this computer. On a Mac it reaches only the Linux of Docker. */
export async function testControl(image: string): Promise<boolean> {
  const exitCode = await runToEnd({
    Image: image,
    User: "root",
    WorkingDir: "/",
    Cmd: ["bash", "-c", `${INSTALL_PC} && timeout 60 pc 'exit 0'`],
    Labels: { [COMPUTER_CONTAINER_LABEL]: "test" },
    HostConfig: { NetworkMode: "none", ...CONTROL },
  });
  console.log(exitCode === 0 ? "A chat can control this computer." : `No chat can control this computer (exit ${exitCode}).`);
  return exitCode === 0;
}
