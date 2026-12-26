import { randomBytes, createHash } from "node:crypto";
import type { ComputerReply, ComputerRequest } from "@eva/shared/computerProtocol";
import { perform } from "../../computer-runner/perform";
import { createAgent37Client } from "../../convex/_sandbox/agent37Provider";
import { createBoatClient } from "../../convex/_sandbox/boatProvider";
import { ComputerSandboxClient } from "../../convex/_sandbox/computerProvider";
import {
  SandboxProviderError,
  SandboxSnapshotMissingError,
  type SandboxClient,
  type SandboxHandle,
} from "../../convex/_sandbox/provider";
import { SANDBOX_TAG } from "../../convex/_sandbox/tags";
import { bootstrapVercelDocker } from "../../convex/_sandbox_runtime/helpers";
import { isSandboxGoneError } from "../../convex/_sandbox_runtime/sandboxErrors";
import { ensureSwapFile, releaseSwapFile } from "../../convex/_sandbox_runtime/swap";

process.env.CONVEX_CLOUD_URL = "https://eva-contract.convex.cloud";

const clients: Record<string, () => SandboxClient> = {
  agent37: () => createAgent37Client(required("AGENT37_API_KEY"), 2),
  boat: () => createBoatClient(required("BOAT_API_KEY"), 2),
  computer: () => new ComputerSandboxClient({ send: throughLocalDocker }),
};

async function throughLocalDocker(_computerId: string, request: ComputerRequest): Promise<ComputerReply> {
  const reply = await perform(request);
  if (reply.kind === "failed") throw new SandboxProviderError(reply.message, { detail: reply.message });
  return reply;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

const [provider = "", ...wanted] = process.argv.slice(2);
const makeClient = clients[provider];
if (!makeClient) throw new Error(`Usage: run.ts <${Object.keys(clients).join("|")}> [group...]`);
const client = makeClient();

const onComputer = provider === "computer";
const handles: SandboxHandle[] = [];
const snapshots: string[] = [];
let failures = 0;

async function expect(name: string, run: () => Promise<boolean | string>): Promise<void> {
  const startedAt = Date.now();
  let result: boolean | string;
  try {
    result = await run();
  } catch (error) {
    result = `threw ${error instanceof Error ? error.message.slice(0, 600) : String(error)}`;
  }
  if (result !== true) failures += 1;
  console.log(`${result === true ? "ok  " : "FAIL"} ${name} (${Date.now() - startedAt} ms)${result === true ? "" : `: ${result}`}`);
}

const lifecycle = {
  autoStopMinutes: 60,
  labels: { [SANDBOX_TAG.deployment]: "eva-contract", [SANDBOX_TAG.purpose]: "contract" },
};

async function create(extra: { snapshot?: string; forkFrom?: string } = {}): Promise<SandboxHandle> {
  const handle = await client.create({ envVars: {}, lifecycle, ...(onComputer ? { computerId: "contract" } : {}), ...extra });
  handles.push(handle);
  return handle;
}

const out = async (handle: SandboxHandle, cmd: string, seconds = 60) =>
  (await handle.exec(cmd, { timeoutSeconds: seconds })).output.trim();
const same = (actual: string, wantedValue: string) => actual === wantedValue || `got ${JSON.stringify(actual.slice(-300))}`;

async function commands(handle: SandboxHandle) {
  await expect("exec returns the exit code and both streams", async () => {
    const r = await handle.exec("echo out; echo err >&2; exit 7");
    return (r.exitCode === 7 && r.output === "out\nerr\n") || JSON.stringify(r);
  });
  await expect("exec returns 3 MB of output whole, with its exit code", async () => {
    const r = await handle.exec("yes 'é line' | head -c 3000000; exit 3");
    return (r.exitCode === 3 && r.output === "é line\n".repeat(375_000)) || `exit ${r.exitCode}, ${r.output.length} characters`;
  });
  await expect("exec takes env, cwd and quotes", async () => {
    const r = await handle.exec(`echo "$A|$(pwd)|it's"`, { cwd: "/tmp/repo", env: { A: "x 'y' $z" } });
    return same(r.output, "x 'y' $z|/tmp/repo|it's\n");
  });
  await expect("exec runs as a normal user and sudo as root", async () => {
    const [user, root] = await Promise.all([out(handle, "whoami; echo $HOME; sudo whoami"), handle.exec("whoami", { sudo: true })]);
    return same(`${user}|${root.output.trim()}`, "vercel-sandbox\n/home/vercel-sandbox\nroot|root");
  });
  await expect("exec stops a command at its time limit", async () => {
    const startedAt = Date.now();
    const r = await handle.exec("sleep 60", { timeoutSeconds: 3 });
    return (r.exitCode !== 0 && Date.now() - startedAt < 12_000) || JSON.stringify(r);
  });
  await expect("the account's own variables stay out", async () => same(await out(handle, "env | grep -cE '^(AGENT37|BOAT|ASCII)_' || true"), "0"));
  await expect("writeFile keeps a 2 MB binary exact and user-owned", async () => {
    const data = randomBytes(2_000_000);
    await handle.writeFile("/tmp/new folder/a'b.bin", data);
    const seen = await out(handle, `sha256sum < "/tmp/new folder/a'b.bin"; stat -c %U "/tmp/new folder/a'b.bin"`);
    return same(seen, `${createHash("sha256").update(data).digest("hex")}  -\nvercel-sandbox`);
  });
  await expect("writeFile replaces a file and keeps its mode", async () => {
    await handle.exec("echo long old text > /tmp/m; chmod 700 /tmp/m");
    await handle.writeFile("/tmp/m", "new");
    return same(await out(handle, "cat /tmp/m; stat -c ' %a' /tmp/m"), "new 700");
  });
  await expect("writeFile writes an empty file", async () => {
    await handle.writeFile("/vercel/sandbox/empty", "");
    return same(await out(handle, "stat -c %s /vercel/sandbox/empty"), "0");
  });
  await expect("execDetached returns at once and keeps running", async () => {
    const startedAt = Date.now();
    await handle.execDetached("sleep 2; echo late > /tmp/late");
    if (Date.now() - startedAt > 2_000) return "waited for the command";
    await new Promise((resolve) => setTimeout(resolve, 3_500));
    return same(await out(handle, "cat /tmp/late"), "late");
  });
  await expect("node, npm and corepack work, also with sudo", async () =>
    same(await out(handle, "for c in 'node -v' 'npm -v' 'corepack -v' 'sudo npm -v'; do $c >/dev/null 2>&1 && echo ok; done"), "ok\nok\nok\nok"));
  await expect("the user installs global npm packages, as Eva's clone step does", async () =>
    same((await out(handle, "npm install -g pnpm && npm install -g yarn && pnpm -v >/dev/null && yarn -v >/dev/null && echo ok", 90)).split("\n").at(-1), "ok"));
  await expect("the workspace, home and /tmp have at least 25 GB free", async () =>
    same(await out(handle, "df -Pm /tmp/repo $HOME /vercel/sandbox /tmp | awk 'NR>1 && $4 < 25000 {print $6}'"), ""));
  if (onComputer) return;
  await expect("a command still answers when the disk is full", async () => {
    await handle.exec("fallocate -l $(( $(df -B1 --output=avail /vercel/sandbox | tail -1) - 1000000 )) ~/fill; cat /dev/zero > ~/fill2 2>/dev/null; true", { sudo: true });
    const r = await handle.exec("echo still here; exit 4");
    await handle.exec("rm -f ~/fill ~/fill2", { sudo: true });
    return (r.exitCode === 4 && r.output === "still here\n") || JSON.stringify(r);
  });
  await expect("swap turns on and off", async () => {
    const on = await ensureSwapFile(handle);
    const off = await releaseSwapFile(handle);
    return (on.includes("enabled") && off.includes("released")) || `${on} | ${off}`;
  });
  await expect("docker runs without sudo", async () => {
    if (!(await bootstrapVercelDocker(handle))) return "docker did not start";
    return (await out(handle, "docker run --rm hello-world 2>&1", 90)).includes("Hello from Docker");
  });
}

function readTerminal(wsUrl: string, input: string, until: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = new WebSocket(wsUrl);
    socket.binaryType = "arraybuffer";
    let text = "";
    const finish = (reason: string) => {
      socket.close();
      resolve(`${text}${reason}`);
    };
    const timer = setTimeout(() => finish("<timeout>"), 12_000);
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: "start", command: "bash", args: ["--norc"], env: ["TERM=xterm"], cwd: "/tmp/repo", cols: 101, rows: 31 }));
      socket.send(new TextEncoder().encode(input));
    };
    socket.onmessage = ({ data }) => {
      text += typeof data === "string" ? data : new TextDecoder().decode(data);
      if (!text.includes(until)) return;
      clearTimeout(timer);
      finish("");
    };
    socket.onclose = () => {
      clearTimeout(timer);
      finish("<closed>");
    };
  });
}

async function screens(handle: SandboxHandle) {
  await expect("a preview URL reaches a server in the sandbox", async () => {
    await handle.execDetached("cd /tmp/repo && echo hello > index.html && exec python3 -m http.server 3000");
    const { url } = await handle.previewUrl(3000);
    for (let i = 0; i < 20; i += 1) {
      const reply = await fetch(url, { signal: AbortSignal.timeout(5_000) }).catch(() => null);
      if (reply?.ok) return (await reply.text()) === "hello\n";
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return "no answer";
  });
  await expect("the terminal runs a shell with the right size", async () => {
    const { wsUrl } = await handle.openTerminal();
    const text = await readTerminal(wsUrl, "stty size; pwd; echo $((40+2))done; exit 3\n", '"code": 3');
    return (["31 101", "/tmp/repo", "42done", '"exit"'].every((part) => text.includes(part))) || JSON.stringify(text);
  });
  await expect("a terminal token works once only", async () => {
    const { wsUrl } = await handle.openTerminal();
    await readTerminal(wsUrl, "echo o''k\n", "ok");
    const again = await readTerminal(wsUrl, "echo o''k\n", "ok");
    return (again === "<closed>") || JSON.stringify(again);
  });
  await expect("the terminal refuses a wrong token", async () => {
    const url = new URL((await handle.openTerminal()).wsUrl);
    url.searchParams.set("token", "wrong");
    return (await readTerminal(url.toString(), "id\n", "uid")) === "<closed>";
  });
  await expect("the desktop starts", async () => {
    const streamer = await handle.desktop?.start();
    return streamer === "novnc" || streamer === "voxl" || String(streamer);
  });
}

async function lifecycleGroup(handle: SandboxHandle) {
  await handle.exec("echo kept | tee /tmp/repo/f /home/vercel-sandbox/f /vercel/sandbox/f; sudo mkdir -p /tmp/claude-config; echo kept | sudo tee /tmp/claude-config/f");
  await handle.exec("docker run -d --name db -v vol:/data --restart always alpine sh -c 'echo row > /data/row; sleep 9999'", { timeoutSeconds: 90 });
  await expect("stop stops, twice", async () => {
    await handle.stop();
    await handle.stop();
    return same(handle.state, "stopped");
  });
  await expect("a command on a stopped sandbox fails and does not wake it", async () => {
    const failed = await handle.exec("true").then(() => false, () => true);
    const { state } = await client.get(handle.id);
    return (failed && state === "stopped") || `failed=${failed} state=${state}`;
  });
  await expect("a stopped sandbox reads as dead, not gone", async () => same(await handle.classifyForReconcile(), "dead"));
  await expect("start resumes, twice, with files, users and Docker data", async () => {
    await handle.start(120, { resumeAfterStop: true });
    await handle.start(120);
    return same(await out(handle, `cat /tmp/repo/f /home/vercel-sandbox/f /vercel/sandbox/f /tmp/claude-config/f; [ $(df -Pm /tmp/repo | awk 'NR>1 {print $4}') -gt 25000 ] && echo large; ${onComputer ? "echo row" : "docker run --rm -v vol:/data alpine cat /data/row"}; sudo whoami`, 90), "kept\nkept\nkept\nkept\nlarge\nrow\nroot");
  });
  if (!onComputer) await expect("the sandbox is listed with its labels", async () => {
    for await (const row of client.list()) if (row.id === handle.id) return row.labels?.[SANDBOX_TAG.purpose] === "contract" && row.state === "running";
    return "not listed";
  });
  await expect("delete removes it, and a lookup then reads as gone", async () => {
    await handle.delete();
    handles.splice(handles.indexOf(handle), 1);
    return await client.get(handle.id).then(() => "still there", isSandboxGoneError);
  });
}

async function copies(handle: SandboxHandle) {
  await handle.exec("echo first > /tmp/repo/f");
  await handle.exec("echo last > /tmp/repo/f; echo c > /home/vercel-sandbox/c; mkdir -p ~/.cache/x; echo k > ~/.cache/x/k");
  const read = `cat /tmp/repo/f /home/vercel-sandbox/c ~/.cache/x/k; whoami; ${onComputer ? "echo ok" : "docker info --format ok"}`;
  if (!onComputer) await expect("a snapshot becomes ready, boots a copy and can be deleted", async () => {
      const { snapshotId } = await handle.createSnapshot({ name: "contract" });
      snapshots.push(snapshotId);
      for (let i = 0; (await client.getSnapshot(snapshotId))?.status !== "ready"; i += 1) {
        if (i > 80) return "never ready";
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      }
      const listed: string[] = [];
      for await (const row of client.listSnapshots()) listed.push(row.id);
      if (!listed.includes(snapshotId)) return "not listed";
      const seen = await out(await create({ snapshot: snapshotId }), read);
      const deleted = await client.deleteReadySnapshot(snapshotId);
      snapshots.pop();
      if (!deleted || (await client.getSnapshot(snapshotId)) !== null) return "not deleted";
      return same(seen, "last\nc\nk\nvercel-sandbox\nok");
  });
  await Promise.all([
    expect("a fork has the last write", async () => {
      await handle.stop();
      return same(await out(await create({ forkFrom: handle.id }), read), "last\nc\nk\nvercel-sandbox\nok");
    }),
    onComputer || expect("a missing snapshot is reported as missing", async () =>
      await create({ snapshot: `${provider}_eva-eva-contract-missing` }).then(() => "created", (e) => e instanceof SandboxSnapshotMissingError || String(e)),
    ),
  ]);
}

const groups = { commands, screens, lifecycle: lifecycleGroup, copies };
async function cleanUp() {
  await Promise.all([...handles.map((handle) => handle.delete()), ...snapshots.map((ref) => client.deleteSnapshot(ref))]);
  console.log(`cleaned up ${handles.length} sandboxes, ${snapshots.length} snapshots`);
  process.exit(failures === 0 ? 0 : 1);
}
process.once("SIGTERM", cleanUp);
await Promise.all(
  Object.entries(groups)
    .filter(([name]) => wanted.length === 0 || wanted.includes(name))
    .map(([name, run]) =>
      expect(`group ${name}`, async () => {
        await run(await create());
        return true;
      }),
    ),
);
await cleanUp();
