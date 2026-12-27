import { execFileSync } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { build } from "esbuild";
import type { ComputerReply, ComputerRequest } from "@eva/shared/computerProtocol";
import { mountedDirs } from "../../callback-src/runtime/sandboxMedia";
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
import { isOwnFolderSandbox } from "../../convex/_sandbox/sandboxRef";
import { SANDBOX_TAG } from "../../convex/_sandbox/tags";
import {
  checkoutSessionBranch,
  cloneRepoInto,
  commitWorkingTree,
  forcePushBranchToOrigin,
  normalizeSnapshotWorktree,
  NO_HOOK_INSTALL,
  OWN_FOLDER_ENV,
  ownFolderGitConfig,
  pushBranchToOrigin,
  recoverUnresolvedGitIndex,
  setupBranch,
  writeBranchPublishPolicy,
} from "../../convex/_sandbox_runtime/git";
import { bootstrapDocker } from "../../convex/_sandbox_runtime/helpers";
import { isSandboxGoneError } from "../../convex/_sandbox_runtime/sandboxErrors";
import { ensureSwapFile, releaseSwapFile } from "../../convex/_sandbox_runtime/swap";

process.env.CONVEX_CLOUD_URL = "https://eva-contract.convex.cloud";

const clients: Record<string, () => SandboxClient> = {
  agent37: () => createAgent37Client(required("AGENT37_API_KEY"), 2),
  boat: () => createBoatClient(required("BOAT_API_KEY"), 2),
  computer: () => new ComputerSandboxClient({
    send: throughLocalDocker,
    lastingHost: async () => null,
    dropHosts: async () => undefined,
  }),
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
    if (!(await bootstrapDocker(handle))) return "docker did not start";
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

function makeFolderWithUnsavedWork(): string {
  const path = mkdtempSync("/tmp/eva-own-folder-");
  const run = (script: string) => execFileSync("bash", ["-ec", script], { cwd: path });
  run(`git init -qb work; git config user.name Me; git config user.email me@example.com
git remote add origin github-work:acme/Shop.git
mkdir -p packages/ui node_modules/host; echo '{"name":"shop","scripts":{"prepare":"husky && lefthook install"},"dependencies":{"is-odd":"3.0.1","husky":"9.1.7","lefthook":"2.3.3"}}' > package.json; echo '{"name":"ui"}' > packages/ui/package.json
echo node_modules > .gitignore; echo 'pre-commit: { commands: { a: { run: echo } } }' > lefthook.yml; echo one > tracked; git add -A; git commit -qm first
echo mine >> tracked; echo new > untracked; echo SECRET=1 > .env; : > .git/info/exclude; echo host > node_modules/host/file`);
  return path;
}

async function folder() {
  const path = makeFolderWithUnsavedWork();
  const here = (script: string) => execFileSync("bash", ["-c", script], { cwd: path, encoding: "utf8" }).trim();
  const state = () => here("git status --porcelain; git log --oneline | wc -l; git branch --show-current; cat tracked .git/config .git/HEAD; cat .git/info/exclude; ls node_modules/host .git/hooks");
  const before = state();
  const volumes = () => here("docker volume ls -q | sort");
  const volumesBefore = volumes();
  const refuses = async (ownFolder: { path: string; repo: string }, message: string) =>
    client.create({ envVars: {}, lifecycle, computerId: "contract", ownFolder }).then(
      (handle) => (handles.push(handle), "created"),
      (error) => String(error).includes(message) || String(error),
    );
  const repo = "acme/shop";
  await expect("a missing folder is refused by name", () => refuses({ path: "/no/such/folder", repo }, "There is no folder /no/such/folder on this computer."));
  await expect("a clone of another repository is refused", () => refuses({ path, repo: "acme/shop-admin" }, "is not a clone of acme/shop-admin"));
  await expect("a folder inside the repository is refused", () => refuses({ path: `${path}/packages/ui`, repo }, "is not the top folder of a Git repository"));
  const handle = await client.create({ envVars: {}, lifecycle, computerId: "contract", ownFolder: { path, repo } });
  handles.push(handle);
  const run = (cmd: string, timeoutSeconds = 60) => handle.exec(cmd, { cwd: "/tmp/repo", timeoutSeconds });
  const seen = async (cmd: string) => (await run(cmd)).output.trim();
  await expect("the chat sees uncommitted work and is marked", async () =>
    (isOwnFolderSandbox(handle.id) && same(await seen("tail -1 tracked; cat untracked .env; git branch --show-current; test -f /etc/eva-own-folder && echo marked"), "mine\nnew\nSECRET=1\nwork\nmarked")));
  await expect("its edits are in the folder, owned by the folder's owner", async () => {
    await run("echo agent > made-by-agent");
    const made = here("cat made-by-agent; stat -c %u made-by-agent; stat -c %u .; rm made-by-agent").split("\n");
    return (made[0] === "agent" && made[1] === made[2]) || made.join(" ");
  });
  await expect("its packages and captures stay out of the folder", async () => {
    const r = await run("ls node_modules; mkdir node_modules/linux packages/ui/node_modules/linux && touch recordings/a.webm screenshots/a.png");
    return (r.exitCode === 0 && same(`${r.output}|${here("ls node_modules packages/ui/node_modules recordings screenshots | grep -cE 'linux|a\\.' || true")}`, "|0")) || r.output;
  });
  await expect("a pnpm install leaves nothing in the folder", async () => {
    const store = OWN_FOLDER_ENV.pnpm_config_store_dir;
    const r = await run(`npm install -g pnpm >/dev/null 2>&1; sudo mkdir -pm 777 ${store}; ${NO_HOOK_INSTALL}; export pnpm_config_store_dir=${store}; [ "$(dirname "$(pnpm store path)")" = ${store} ] || echo wrong store; pnpm install --no-lockfile --config.confirm-modules-purge=false 2>&1 | tail -5; node -e "console.log(require('is-odd')(3))"`, 60);
    return (!r.output.includes("wrong store") && r.output.trim().endsWith("true") && same(here("ls -A | tr '\\n' ' '"), ".env .git .gitignore lefthook.yml node_modules package.json packages recordings screenshots tracked untracked")) || r.output;
  });
  await expect("Git uses HTTPS for the person's own SSH host name, and does not tidy up their repository", async () =>
    same(await seen(`${ownFolderGitConfig({ owner: "acme", name: "shop" })} && git ls-remote --get-url origin && git ls-remote --get-url git@github.com:a/b.git && git config gc.auto`), "https://github.com/acme/Shop.git\nhttps://github.com/a/b.git\n0"));
  await expect("only Eva's own picture folders are posted", async () => {
    const mountInfo = await seen("cat /proc/self/mountinfo");
    return same(mountedDirs(["/tmp/repo/recordings", "/tmp/repo/packages/recordings", "/tmp/repo"], mountInfo).join(" "), "/tmp/repo/recordings /tmp/repo");
  });
  await expect("the end of a turn commits nothing, and Eva's skills stay out", async () => {
    here("git switch -qc eva/session-x");
    const { outputFiles } = await build({
      stdin: { contents: 'import { persistTurnWork } from "./runtime/turnPersist"; import { materializeSystemSkills } from "./runtime/systemSkills"; materializeSystemSkills(); persistTurnWork();', resolveDir: "callback-src" },
      bundle: true, platform: "node", format: "cjs", write: false,
    });
    await handle.writeFile("/tmp/turn-end.cjs", outputFiles[0]?.text ?? "");
    await handle.writeFile("/tmp/eva-system-skills.json", JSON.stringify({ skills: [{ name: "eva-test", stub: "<!-- eva:system-skill -->" }] }));
    const turnEnd = async () => {
      await run("git config --global user.name Eva; git config --global user.email eva@example.com; node /tmp/turn-end.cjs");
      return here("git log --oneline | wc -l; ls .claude 2>/dev/null || true");
    };
    const inFolder = await turnEnd();
    const skill = await seen("ls ~/.claude/skills");
    await handle.exec("rm /etc/eva-own-folder", { sudo: true });
    const withoutMarker = await turnEnd();
    await handle.exec("touch /etc/eva-own-folder", { sudo: true });
    here("git reset -q --mixed HEAD~1; rm -rf .claude .agents; git switch -q work; git branch -qD eva/session-x; : > .git/info/exclude");
    return same(`${inFolder}|${skill}|${withoutMarker}`, "1|eva-test|2\nskills");
  });
  await expect("Eva's own steps refuse to change its Git state", async () => {
    const steps = [
      () => checkoutSessionBranch(handle, "eva/x", "work"),
      () => setupBranch(handle, "eva/x", "work"),
      () => normalizeSnapshotWorktree(handle),
      () => recoverUnresolvedGitIndex(handle),
      () => commitWorkingTree(handle, "/tmp/repo", "x"),
      () => pushBranchToOrigin(handle, "acme", "shop", "eva/x"),
      () => forcePushBranchToOrigin(handle, "acme", "shop", "eva/x"),
      () => cloneRepoInto(handle, 1, "acme", "shop", "/tmp/repo"),
      () => writeBranchPublishPolicy(handle, { mode: "publish", chatBranch: "eva/x", pinned: false }),
    ];
    const ran = await Promise.all(steps.map((step) => step().then(() => true, (error) => !String(error).includes("own folder"))));
    return ran.every((didRun) => !didRun) || JSON.stringify(ran);
  });
  await expect("a stop and a start keep the folder and the packages", async () => {
    await handle.stop();
    await handle.start(60);
    return same(await seen("cat untracked; ls node_modules"), "new\nhusky\nis-odd\nlefthook\nlinux");
  });
  await expect("the folder is as it was, also after the chat is deleted", async () => {
    const during = state();
    await handle.delete();
    handles.splice(handles.indexOf(handle), 1);
    return (before === during && same(state(), before)) || during;
  });
  await expect("no volume is left behind", async () => same(volumes(), volumesBefore));
  rmSync(path, { recursive: true });
}

const groups = { commands, screens, lifecycle: lifecycleGroup, copies, ...(onComputer ? { folder } : {}) };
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
