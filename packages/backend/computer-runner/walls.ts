import { setTimeout } from "node:timers/promises";
import { COMPUTER_CONTAINER_LABEL } from "@eva/shared/computerProtocol";
import { SETUP_SCRIPTS } from "../convex/_computers/setupScripts.generated";
import { dockerInChat } from "./chatDocker";
import { runToEnd } from "./dockerApi";
import { WSL_LINUX } from "./wslLinux";

const TEST = `unshare -Urmpfn true || exit 1
for type in proc sysfs; do unshare -Urmpfn mount -t $type new /mnt 2>/dev/null && exit 1; done; true`;

let walls: Promise<object> | undefined;

/**
 * What a chat gets for its own Docker, or nothing when this computer cannot keep such
 * a chat inside. Then its chats have the usual walls and no Docker. The settings of the
 * computer are closed in the /proc and /sys of a chat. But with namespaces of its own,
 * a chat could mount new ones where the kernel does not refuse that, so this tries it.
 * Only in an image that Eva built: an agent can change the programs in that of a chat.
 */
export async function chatWalls(builtImage: () => Promise<string>): Promise<object> {
  walls ??= builtImage().then(testWalls).catch((error) => {
    walls = undefined;
    throw error;
  });
  return await walls;
}

async function testWalls(image: string): Promise<object> {
  const options = dockerInChat();
  if (Object.keys(options).length === 0) return options;
  const exitCode = await runToEnd({
    Image: image,
    User: "root",
    WorkingDir: "/",
    Cmd: ["bash", "-c", TEST],
    Labels: { [COMPUTER_CONTAINER_LABEL]: "test" },
    HostConfig: { NetworkMode: "none", ...options },
  });
  console.log(exitCode === 0 ? "Docker works in chats." : "Chats get no Docker: this computer cannot keep it inside.");
  return exitCode === 0 ? options : {};
}

async function runOnComputer(image: string, script: string, options: { AutoRemove?: boolean } = {}): Promise<number> {
  return await runToEnd({
    Image: image,
    User: "root",
    WorkingDir: "/",
    Cmd: ["chroot", "/host", "sh", "-euc", script],
    Labels: { [COMPUTER_CONTAINER_LABEL]: "update" },
    HostConfig: { NetworkMode: "host", PidMode: "host", Binds: ["/:/host"], ...options },
  });
}

const NOTHING_TO_DO = 3;
const UPDATE = `[ -e /usr/local/bin/eva-run ] || exit ${NOTHING_TO_DO}
${WSL_LINUX}
# The script on the Windows side. A new one loads at the next sign-in.
cat >/tmp/keep-running.ps1 <<'KEEP_RUNNING'
${SETUP_SCRIPTS["keep-running"]}KEEP_RUNNING
for file in /mnt/?/Users/*/AppData/Local/Eva/keep-running.ps1; do
  [ ! -f "$file" ] || cmp -s /tmp/keep-running.ps1 "$file" || { cp /tmp/keep-running.ps1 "$file.new" && mv "$file.new" "$file"; } || true
done
find /usr/local/bin/eva-* /etc/wsl.conf -newer /var/run/docker.pid | grep -q . || exit ${NOTHING_TO_DO}`;

/**
 * Gives Eva's own Linux on Windows, and Eva's script beside it, the newest version. True
 * when Docker started before the change in that Linux, so a new start can help. A person's own Linux there does not have them.
 */
export async function updateWslLinux(image: string): Promise<boolean> {
  const exitCode = await runOnComputer(image, UPDATE);
  if (exitCode !== 0 && exitCode !== NOTHING_TO_DO) console.error(`The update of Linux failed (exit ${exitCode})`);
  return exitCode === 0;
}

const RESTART_MS = 60_000;

/** Ends Docker there, and so this program too. keep-running.ps1 starts both again. */
export async function restartWslLinux(image: string): Promise<void> {
  await runOnComputer(image, "kill $(cat /var/run/docker.pid)", { AutoRemove: true });
  await setTimeout(RESTART_MS);
}
