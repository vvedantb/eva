import { randomBytes, createHash } from "node:crypto";
import type { ComputerReply, ComputerRequest } from "@eva/shared/computerProtocol";
import { ensureImage, prepareWalls } from "../../computer-runner/docker";
import { call } from "../../computer-runner/dockerApi";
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
import { READ_CONTENTS_COMMAND, TOOLS, parseContents, recordContentsLines } from "../../convex/_repoSnapshots/contents";
import { INSTALL_CLAUDE_PLUGINS } from "../../convex/_sandbox_runtime/agentTools";
import { dependencyInstallCommand } from "../../convex/_sandbox_runtime/git";
import { bootstrapDocker } from "../../convex/_sandbox_runtime/helpers";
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

async function create(extra: { snapshot?: string; forkFrom?: string; controlsComputer?: boolean } = {}): Promise<SandboxHandle> {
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
  await expect("the user installs global npm packages, and Eva's clone step finds pnpm and yarn", async () =>
    same((await out(handle, `npm install -g semver && semver 1.2.3 && ${["pnpm", "yarn"].map((pm) => dependencyInstallCommand(pm, "/tmp").split(" && ")[0]).join(" && ")} && pnpm -v >/dev/null && yarn -v >/dev/null && echo ok`, 90)).split("\n").at(-1), "ok"));
  await expect("the workspace, home and /tmp have at least 25 GB free", async () =>
    same(await out(handle, "df -Pm /tmp/repo $HOME /vercel/sandbox /tmp | awk 'NR>1 && $4 < 25000 {print $6}'"), ""));
  if (onComputer) {
    await expect("the comparison with the cloud does not start docker", async () => {
      await handle.exec(recordContentsLines("/tmp/repo").join("\n"), { timeoutSeconds: 130 });
      const contents = parseContents(await out(handle, READ_CONTENTS_COMMAND));
      return same(`${JSON.stringify(contents?.containers)} ${await out(handle, "pgrep -x dockerd || echo none")}`, "[] none");
    });
  }
  await expect("docker runs without sudo", async () => {
    if (!onComputer && !(await bootstrapDocker(handle))) return "docker did not start";
    return (await out(handle, "docker run --rm hello-world 2>&1", 90)).includes("Hello from Docker");
  });
  if (onComputer) {
    await expect("a chat on a computer has the tools of the cloud", async () =>
      same(await out(handle, `for tool in ${TOOLS.join(" ")}; do command -v $tool >/dev/null || echo $tool; done`), ""));
    await expect("the editor starts on a computer", async () => {
      await handle.execDetached("code-server --port 8449 --auth none --bind-addr 127.0.0.1 /tmp/repo > /tmp/code-server.log 2>&1");
      return same(await out(handle, "for i in $(seq 1 40); do curl -fsSL http://127.0.0.1:8449/ >/dev/null 2>&1 && echo up && exit; sleep 0.5; done; tail -5 /tmp/code-server.log"), "up");
    });
    await expect("the Claude plugins of the cloud are on a computer", async () =>
      same(await out(handle, `${INSTALL_CLAUDE_PLUGINS} && ls /home/eva/.claude/plugins/marketplaces | wc -l`), "3"));
    return;
  }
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
  await handle.exec("docker run -d --name db -v vol:/data --restart always alpine sh -c '[ -e /data/row ] || echo row > /data/row; sleep 9999'", { timeoutSeconds: 90 });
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
    return same(await out(handle, `cat /tmp/repo/f /home/vercel-sandbox/f /vercel/sandbox/f /tmp/claude-config/f; [ $(df -Pm /tmp/repo | awk 'NR>1 {print $4}') -gt 25000 ] && echo large; docker run --rm -v vol:/data alpine cat /data/row; sudo whoami`, 90), "kept\nkept\nkept\nkept\nlarge\nrow\nroot");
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
  const read = `cat /tmp/repo/f /home/vercel-sandbox/c ~/.cache/x/k; whoami; docker info --format ok`;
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

async function dockerOnComputer(handle: SandboxHandle) {
  if (!onComputer) return;
  const query = (sql: string) =>
    `for i in $(seq 1 60); do docker exec db psql -U postgres -h 127.0.0.1 -qtAc "${sql}" 2>/dev/null && break; sleep 0.5; done`;
  await expect("a database, a mounted repo file, a build and a local port work", async () => {
    await handle.exec("mkdir -p /tmp/repo/d && cd /tmp/repo/d && echo from the repo > f && printf 'FROM alpine\\nCOPY f /f\\nRUN cat /f\\n' > Dockerfile");
    await handle.exec("docker run -d --name db --restart always -v rows:/var/lib/postgresql/data -p 5432:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:14-alpine", { timeoutSeconds: 120 });
    await handle.exec(query("create table if not exists t(x int); insert into t values (41), (42)"));
    const seen = await out(handle, `docker build -q -t mine /tmp/repo/d >/dev/null && docker run --rm mine cat /f; docker run --rm -v /tmp/repo/d:/d mine cat /d/f; (exec 3<>/dev/tcp/127.0.0.1/5432) && echo open; ${query("select sum(x) from t")}`, 120);
    const works = same(seen, "from the repo\nfrom the repo\nopen\n83");
    return works === true || `${works} ${await out(handle, "docker ps -a; docker logs db 2>&1 | tail -30; tail -30 /tmp/dockerd.log; uptime")}`;
  });
  await expect("the comparison with the cloud sees the containers and the rows", async () => {
    await handle.exec(recordContentsLines("/tmp/repo").join("\n"), { timeoutSeconds: 120 });
    const contents = parseContents(await out(handle, READ_CONTENTS_COMMAND));
    return same(JSON.stringify([contents?.containers, contents?.tables]), '[["postgres:14-alpine"],[{"name":"public.t","rows":2}]]');
  });
  await expect("a container that is quiet for a while still gives its output and exit code", async () =>
    same(await out(handle, "docker exec db sh -c 'sleep 1; echo hi; exit 3'; echo $?; docker run --rm mine sh -c 'sleep 1; echo hi; exit 3'; echo $?"), "hi\n3\nhi\n3"));
  await expect("docker answers many programs that connect at the same time", async () => {
    const connect = "import socket\nopen = [socket.socket(socket.AF_UNIX) for _ in range(40)]\nfor s in open:\n s.setblocking(False); s.connect(\"/var/run/docker.sock\")\nprint(\"all in\")";
    return same(await out(handle, `python3 -c '${connect}' 2>&1 | tail -1; docker info --format ok`, 60), "all in\nok");
  });
  await expect("root in a chat cannot change the computer, also not in new namespaces", async () => {
    const open = "for f in kernel/core_pattern vm/drop_caches fs/suid_dumpable; do (: >> /proc/sys/$f) 2>/dev/null && echo open $f; done; (: >> /proc/sysrq-trigger) 2>/dev/null && echo open sysrq; mkdir -p /tmp/p; mount -t proc p /tmp/p 2>/dev/null && echo fresh proc; mount -t sysfs s /tmp/p 2>/dev/null && echo fresh sys; umount /proc/sys/kernel 2>/dev/null && echo unmasked; true";
    const quoted = `'${open}'`;
    const run = await handle.exec(`sh -c ${quoted}; unshare -Urmpfn sh -c ${quoted}; unshare -Um --map-users=0:0:65536 --map-groups=0:0:65536 sh -c ${quoted}; docker run -q --rm --privileged --pid host -v /proc:/host alpine sh -c '(: >> /host/sys/kernel/core_pattern) 2>/dev/null && echo open; echo tried'`, { sudo: true, timeoutSeconds: 60 });
    return same(run.output, "tried\n");
  });
  await expect("a chat opens no way to the computer below it, and its containers cannot read it", async () => {
    await handle.exec("echo secret > /tmp/repo/secret; SECRET=in-chat setsid sleep 60 >/dev/null 2>&1 &");
    const sockets = "for family in (40, 38):\n try: socket.socket(family, 5 if family == 38 else 1); print(\"open\", family)\n except OSError as error: print(error.errno)";
    const seen = await out(handle, `sudo python3 -c 'import socket\n${sockets}'; docker run -q --rm alpine sh -c 'cat /proc/[0-9]*/root/tmp/repo/secret /proc/[0-9]*/environ 2>/dev/null | grep -c secret\\|in-chat'`, 60);
    return same(seen, "1\n1\n0");
  });
  await expect("a chat can use all but one processor and a fifth of the memory, also one with older limits", async () => {
    const limits = "cut -d' ' -f1 /sys/fs/cgroup/cpu.max; cat /sys/fs/cgroup/memory.max; awk '/MemTotal/ {printf \"%.0f\\n\", $2 * 1024}' /proc/meminfo; nproc";
    const hasAll = async (chat: SandboxHandle) => {
      const [cpu = 0, limit = 0, total = 0, processors = 0] = (await out(chat, limits)).split("\n").map(Number);
      const isRight = cpu === Math.max(1, processors - 1) * 100_000 && Math.abs(limit / total - 0.8) < 0.01;
      return isRight || `cpu ${cpu}, memory ${limit} of ${total}, ${processors} processors`;
    };
    if (!Number(await out(handle, "cat /sys/fs/cgroup/memory.max 2>/dev/null"))) {
      console.log("     this computer cannot limit a chat");
      return true;
    }
    const older = await create();
    await older.stop();
    await call("POST", `/containers/${older.id.split("_").at(-1)}/update`, { NanoCpus: 1e9, Memory: 1024 ** 3, MemorySwap: 2 * 1024 ** 3 });
    await older.start(120);
    const [first, second] = [await hasAll(handle), await hasAll(older)];
    return first === true ? second : first;
  });
  await expect("root in a chat cannot raise the limits of the chat", async () => {
    const raise = "[ $(cat /sys/fs/cgroup/memory.max) != max ] || { echo no limits here; exit; }; unshare -UrmC sh -c 'mkdir -p /tmp/c && mount -t cgroup2 c /tmp/c && echo max >/tmp/c/memory.max' 2>/dev/null; cat /sys/fs/cgroup/memory.max";
    const { output } = await handle.exec(raise, { sudo: true });
    return !output.startsWith("max") || output;
  });
  const { snapshotId } = await handle.createSnapshot({ name: "contract" });
  snapshots.push(snapshotId);
  const copyHasRows = async (copy: SandboxHandle) =>
    same(await out(copy, `${query("select sum(x) from t")}; docker run --rm --pull never mine cat /f; docker exec db psql -U postgres -qtAc 'insert into t values (1)' && echo wrote`, 90), "83\nfrom the repo\nwrote");
  let fromSnapshot: SandboxHandle | undefined;
  await expect("a chat from a snapshot has the same containers, images and rows", async () => {
    fromSnapshot = await create({ snapshot: snapshotId });
    return await copyHasRows(fromSnapshot);
  });
  await expect("two forks of it at once have them too, with their own rows", async () => {
    if (!fromSnapshot) return "no source";
    const copy = { forkFrom: fromSnapshot.id };
    const [fork] = await Promise.all([create(copy), create(copy)]);
    const [first, second] = await Promise.all([out(fromSnapshot, query("select sum(x) from t")), out(fork, query("select sum(x) from t"))]);
    return same(`${first} ${second} ${await out(fork, "docker exec db psql -U postgres -qtAc 'insert into t values (5) returning x'")}`, "84 84 5");
  });
  await expect("the containers come back after a stop", async () => {
    await fromSnapshot?.stop();
    await fromSnapshot?.start(120);
    return same(fromSnapshot ? await out(fromSnapshot, query("select sum(x) from t")) : "", "84");
  });
}

async function control(appChat: SandboxHandle) {
  if (!onComputer) return;
  const handle = await create({ controlsComputer: true });
  const onWindows = (await out(handle, "ls -d /mnt/c/Windows 2>/dev/null")) !== "";
  await expect("a chat controls the computer as its person, not as root", async () => {
    const person = await out(handle, onWindows ? "pc '$env:USERNAME; Test-Path $HOME'" : "pc 'whoami; test -d ~ && echo True'");
    return /^(?!root)\S+\s+True$/.test(person) || person;
  });
  await expect("a command there keeps its quotes, letters and exit code", async () => {
    const r = await handle.exec(`pc "echo \\"it's é & <b>\\"; exit 7"`);
    return (r.exitCode === 7 && r.output.trim() === "it's é & <b>") || JSON.stringify(r);
  });
  await expect("a command that fails there says why in plain text", async () => {
    const r = await handle.exec("pc 'cat no-such-file'");
    return (r.exitCode !== 0 && r.output.includes("no-such-file") && !r.output.includes("CLIXML")) || JSON.stringify(r);
  });
  await expect("the chat reads and writes the files of the computer", async () => {
    const [file, seen] = onWindows ? ["/mnt/c/Users/Public/eva-test.txt", "C:/Users/Public/eva-test.txt"] : ["/computer/tmp/eva-test.txt", "/tmp/eva-test.txt"];
    const write = onWindows ? `echo written > ${file}` : `pc 'echo written > ${seen}'`;
    return same(await out(handle, `${write}; cat ${file}; pc 'cat ${seen}; rm ${seen}'; ls ${file} 2>/dev/null; true`), "written\nwritten");
  });
  await expect("it still can after a stop", async () => {
    await handle.stop();
    await handle.start(120);
    return same(await out(handle, "pc 'echo back'"), "back");
  });
  await expect("it does not see the programs of other chats", async () => {
    await appChat.execDetached("exec -a other-chat sleep 60");
    return same(await out(handle, "ps -ef | grep -c '[o]ther-chat'"), "0");
  });
  if (!onWindows) return;
  await expect("a chat of an app cannot start Windows programs", async () => {
    const program = Buffer.from(await out(handle, "base64 -w0 /mnt/c/Windows/System32/whoami.exe"), "base64");
    await handle.exec("install -m 755 /mnt/c/Windows/System32/whoami.exe /tmp/whoami.exe");
    await appChat.writeFile("/tmp/whoami.exe", program);
    const run = "chmod 755 /tmp/whoami.exe; for id in 0 1 2; do sudo WSL_INTEROP=/run/WSL/${id}_interop timeout 10 /tmp/whoami.exe && echo started; done; ls /run/WSL 2>/dev/null; true";
    const { output } = await appChat.exec(run, { timeoutSeconds: 60 });
    return !/started|\\/.test(output) || output;
  });
}

const groups = { commands, screens, lifecycle: lifecycleGroup, copies, docker: dockerOnComputer, control };
async function cleanUp() {
  await Promise.all([...handles.map((handle) => handle.delete()), ...snapshots.map((ref) => client.deleteSnapshot(ref))]);
  console.log(`cleaned up ${handles.length} sandboxes, ${snapshots.length} snapshots`);
  process.exit(failures === 0 ? 0 : 1);
}
process.once("SIGTERM", cleanUp);
if (onComputer) {
  await ensureImage();
  await prepareWalls();
}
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
