import { randomUUID } from "node:crypto";

const BASE = "https://boat.dev/api/v1";
const key = process.env.BOAT_API_KEY;
if (!key) throw new Error("Set BOAT_API_KEY");
const LABEL = { "eva.purpose": "provider-spike" };
const created = new Set();
const savedSnapshots = new Set();
const results = {};
const stopSignal = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => stopSignal.abort(new Error(signal)));
const deadline = setTimeout(() => stopSignal.abort(new Error("deadline")), 100_000);
const limit = (ms) => AbortSignal.any([AbortSignal.timeout(ms), stopSignal.signal]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(method, path, body, headers = {}, signal = limit(60_000)) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    signal,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { status: response.status, ok: response.ok, json };
}
async function must(...args) {
  const result = await api(...args);
  if (!result.ok)
    throw new Error(
      `${args[0]} ${args[1]} -> ${result.status} ${JSON.stringify(result.json).slice(0, 400)}`,
    );
  return result.json;
}
const read = async (id) => (await must("GET", `/sandboxes/${id}`)).sandbox;
async function waitFor(id, states, timeoutMs = 90_000) {
  const startedAt = Date.now();
  for (;;) {
    const sandbox = await read(id);
    if (states.includes(sandbox.state)) return Date.now() - startedAt;
    if (sandbox.state === "error") throw new Error(`error: ${sandbox.error}`);
    if (Date.now() - startedAt > timeoutMs)
      throw new Error(`${id} stuck in ${sandbox.state}`);
    await sleep(300);
  }
}
const UP = ["ready", "idle", "running"];
async function start(body, path = "/sandboxes") {
  const startedAt = Date.now();
  const made = await must("POST", path, { ttlSeconds: 1800, noEnv: true, ...body }, {
    "Idempotency-Key": randomUUID(),
  });
  const id = made.sandbox.id;
  created.add(id);
  await waitFor(id, UP);
  return { id, ms: Date.now() - startedAt };
}
async function sh(id, command, opts = {}) {
  const startedAt = Date.now();
  const r = await api("POST", `/sandboxes/${id}/commands`, {
    command,
    timeoutSeconds: 120,
    ...opts,
  });
  const j = r.json;
  return { http: r.status, code: j.exitCode, out: (j.stdout ?? "").trim(), err: (j.stderr ?? "").trim(), ms: Date.now() - startedAt, j };
}
async function check(name, run) {
  try {
    results[name] = await run();
  } catch (error) {
    results[name] = { FAILED: String(error.message ?? error).slice(0, 500) };
  }
  console.log(name, JSON.stringify(results[name]));
}

const MARKERS = ["/tmp/repo", "/tmp/claude-config", "/eva/repo", "/vercel/sandbox", "/home/user", "/eva-cache"];
const readMarkers = `for d in ${MARKERS.join(" ")}; do if [ -f $d/marker ]; then echo "$d kept"; else echo "$d LOST"; fi; done`;

const server = `cat > /home/user/srv.cjs <<'JS'
const http=require("http"),c=require("crypto");
const s=http.createServer((q,r)=>{r.setHeader("Set-Cookie","a=b; Secure; SameSite=None; Partitioned");r.end(JSON.stringify({host:q.headers.host,xf:q.headers["x-forwarded-for"]?1:0,ip:q.socket.remoteAddress}))});
s.on("upgrade",(q,k)=>{const a=c.createHash("sha1").update(q.headers["sec-websocket-key"]+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");k.write("HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: "+a+"\\r\\n\\r\\n");k.write(Buffer.concat([Buffer.from([0x81,2]),Buffer.from("ok")]))});
s.listen(Number(process.argv[2]),"0.0.0.0");
JS`;

async function runtime(main) {
  await check("system", async () => {
    const r = await sh(main, `. /etc/os-release; echo "$PRETTY_NAME | $(uname -r) | $(whoami) | $HOME | $(pwd) | cpu $(nproc) | $(free -g | awk '/Mem/{print $2}')GB | $(df -h / | tail -1 | awk '{print $2" "$4}') | shm $(df -h /dev/shm | tail -1 | awk '{print $2}') | pid1 $(ps -p1 -o comm=) | tmp $(stat -f -c %T /tmp)"; sudo -n true && echo sudo-ok; for t in node pnpm git jq gh tmux docker ffmpeg claude codex Xvnc unzip; do printf "%s=%s " $t "$(command -v $t || echo none)"; done; curl -6 -m 5 -s https://ipv6.google.com >/dev/null && echo ipv6-yes || echo ipv6-no`);
    return { out: r.out, err: r.err };
  });
  await check("execContract", async () => {
    const fail = await sh(main, "echo out; echo err >&2; exit 7");
    const envOnly = await sh(main, 'echo "$A"', { env: { A: "b" } });
    const cwdHome = await sh(main, "pwd", { cwd: "/home/user" });
    const cwdOutside = await sh(main, "pwd", { cwd: "/etc" });
    const root = await sh(main, "whoami", { user: "root" });
    const bash = await sh(main, "[[ a == a ]] && echo bash-ok");
    const slow = await sh(main, "sleep 5", { timeoutSeconds: 1 });
    const times = [];
    for (let i = 0; i < 5; i++) times.push((await sh(main, "true")).ms);
    const big = await sh(main, "head -c 3000000 /dev/zero | tr '\\0' x");
    return { fail: [fail.http, fail.code, fail.out, fail.err], env: envOnly.out, cwdHome: cwdHome.out, cwdOutside: [cwdOutside.http, cwdOutside.j.code ?? cwdOutside.out], root: [root.http, root.out], bash: bash.out, timeout: [slow.http, slow.j], times, bigChars: big.out.length, bigFlags: Object.keys(big.j) };
  });
  await check("writeFile", async () => {
    const bytes = Buffer.alloc(4_000_000, 7);
    const r = await api("PUT", `/sandboxes/${main}/files`, { path: "/tmp/spike.bin", content: bytes.toString("base64"), encoding: "base64" });
    const nested = await api("PUT", `/sandboxes/${main}/files`, { path: "/tmp/a/b/c.txt", content: "hi" });
    const root = await api("PUT", `/sandboxes/${main}/files`, { path: "/vercel/sandbox/.eva-env.sh", content: "export X=1" });
    const size = await sh(main, "stat -c %s /tmp/spike.bin; cat /tmp/a/b/c.txt; ls -la /vercel/sandbox/.eva-env.sh");
    return { big: [r.status, r.json.code], nested: nested.status, rootDir: [root.status, root.json.code], seen: size.out, err: size.err };
  });
  await check("repoAndDocker", async () => {
    const clone = await sh(main, "git clone --depth 1 https://github.com/vercel/ms.git /tmp/ms 2>&1 | tail -1; ls /tmp/ms | wc -l");
    const docker = await sh(main, "until docker info >/dev/null 2>&1; do sleep 1; done; docker run --rm hello-world | grep Hello");
    const swap = await sh(main, "sudo fallocate -l 1G /swp && sudo chmod 600 /swp && sudo mkswap /swp >/dev/null && sudo swapon /swp && swapon --show; sudo swapoff /swp; sudo rm -f /swp");
    return { clone: clone.out, cloneMs: clone.ms, docker: docker.out, dockerErr: docker.err, dockerMs: docker.ms, swap: swap.out, swapErr: swap.err };
  });
}

async function lifecycle(main) {
  await check("markers", async () => {
    const r = await sh(main, `for d in ${MARKERS.join(" ")}; do sudo mkdir -p $d; sudo chown $(whoami) $d; echo x > $d/marker; done; mkdir -p ~/.cache/x; echo x > ~/.cache/x/marker; sudo mkdir -p /eva/bound /tmp/bound; sudo mount --bind /eva/bound /tmp/bound; echo x | sudo tee /tmp/bound/marker >/dev/null; sudo apt-get install -y -qq sl >/dev/null 2>&1; echo done`);
    return { out: r.out, err: r.err, ms: r.ms };
  });
  await sh(main, server);
  await api("POST", `/sandboxes/${main}/commands`, { command: "node /home/user/srv.cjs 3000", detached: true });
  const publicUrl = (await must("POST", `/sandboxes/${main}/host`, { port: 3000, public: true })).url;
  await check("stop", async () => {
    const startedAt = Date.now();
    await must("POST", `/sandboxes/${main}/stop`);
    const accepted = Date.now() - startedAt;
    await waitFor(main, ["archived"]);
    const stoppedMs = Date.now() - startedAt;
    const execStopped = await sh(main, "echo hi");
    const after = (await read(main)).state;
    const preview = await fetch(publicUrl, { signal: limit(10_000) }).then((r) => r.status, (e) => `no answer: ${e.cause?.code ?? e.message}`);
    await sleep(3000);
    return { accepted, stoppedMs, execStopped: [execStopped.http, execStopped.j.code], stateAfterExec: after, preview, stateAfterPreview: (await read(main)).state };
  });
  await check("resumeWarm", async () => {
    const startedAt = Date.now();
    await must("POST", `/sandboxes/${main}/resume`, { noEnv: true, ttlSeconds: 1800 });
    await waitFor(main, UP);
    const ms = Date.now() - startedAt;
    const r = await sh(main, `${readMarkers}; pgrep -f '[s]rv.cjs' >/dev/null && echo process-alive || echo process-gone; mountpoint -q /tmp/bound && echo bind-kept || echo bind-gone`);
    return { ms, sameUrlStatus: await fetch(publicUrl, { signal: limit(10_000) }).then((r) => r.status, () => 0), out: r.out.split("\n") };
  });
  await check("resumeCold", async () => {
    await must("POST", `/sandboxes/${main}/stop`);
    await waitFor(main, ["archived"]);
    const startedAt = Date.now();
    await must("POST", `/sandboxes/${main}/resume`, { freshMachine: true, noEnv: true, ttlSeconds: 1800 });
    await waitFor(main, UP);
    const ms = Date.now() - startedAt;
    const r = await sh(main, `${readMarkers}; pgrep -f '[s]rv.cjs' >/dev/null && echo process-alive || echo process-gone; mountpoint -q /tmp/bound && echo bind-kept || echo bind-gone; sudo test -f /eva/bound/marker && echo bound-data-kept; test -f ~/.cache/x/marker && echo cache-kept || echo cache-LOST; ls -d /tmp/ms 2>/dev/null || echo tmp-ms-LOST; ls /usr/games/sl; stat -c '%U %n' /eva/repo`);
    await api("POST", `/sandboxes/${main}/commands`, { command: "node /home/user/srv.cjs 3000", detached: true });
    await sleep(2000);
    return { ms, out: r.out.split("\n"), sameUrlStatus: (await fetch(publicUrl, { signal: limit(10_000) })).status };
  });
}

async function copies(main) {
  await check("copyMarkers", async () => {
    const r = await sh(main, `for d in ${MARKERS.join(" ")}; do sudo mkdir -p $d; sudo chown $(whoami) $d; echo x > $d/marker; done; mkdir -p ~/.cache/x; echo x > ~/.cache/x/marker; sudo mkdir -p /eva/bound /tmp/bound; sudo mount --bind /eva/bound /tmp/bound; echo x | sudo tee /tmp/bound/marker >/dev/null; sudo apt-get install -y -qq sl >/dev/null 2>&1; echo done`);
    return { out: r.out, err: r.err, ms: r.ms };
  });
  await check("savedSnapshot", async () => {
    const name = `eva-spike-${Date.now()}`;
    await sh(main, "echo exact > /eva/repo/exact");
    const startedAt = Date.now();
    await must("POST", "/saved-snapshots", { sandboxId: main, name });
    savedSnapshots.add(name);
    let snap;
    do {
      await sleep(1000);
      snap = (await must("GET", `/saved-snapshots/${name}`)).snapshot;
    } while (snap.status === "saving" && Date.now() - startedAt < 240_000);
    const saveMs = Date.now() - startedAt;
    const f = await start({ from: name, labels: LABEL });
    const r = await sh(f.id, `${readMarkers}; test -f /eva/repo/exact && echo exact-kept; command -v sl || ls /usr/games/sl`);
    const missing = await api("POST", "/sandboxes", { from: "eva-spike-does-not-exist", noEnv: true });
    return { status: snap.status, saveMs, bootMs: f.ms, out: r.out.split("\n"), missing: [missing.status, missing.json.code] };
  });
  await check("forkRunning", async () => {
    const startedAt = Date.now();
    while (!(await read(main)).snapshotAvailable && Date.now() - startedAt < 80_000) await sleep(1000);
    const firstSnapshotMs = Date.now() - startedAt;
    await sh(main, "echo late > /eva/repo/late");
    const f = await start({ labels: LABEL }, `/sandboxes/${main}/fork`);
    const r = await sh(f.id, `${readMarkers}; test -f /eva/repo/late && echo late-kept || echo late-LOST`);
    return { firstSnapshotMs, ms: f.ms, out: r.out.split("\n") };
  });
}

async function access(main) {
  let publicUrl;
  await check("preview", async () => {
    await sh(main, server);
    const detached = await api("POST", `/sandboxes/${main}/commands`, { command: "node /home/user/srv.cjs 3000", detached: true });
    await sleep(1500);
    const hosted = await must("POST", `/sandboxes/${main}/host`, { port: 3000, public: true });
    publicUrl = hosted.url;
    let page;
    const startedAt = Date.now();
    for (let i = 0; i < 30; i++) {
      page = await fetch(publicUrl, { signal: limit(10_000) });
      if (page.ok) break;
      await sleep(500);
    }
    const ws = await new Promise((resolve) => {
      const socket = new WebSocket(publicUrl.replace("https", "wss"));
      socket.onmessage = (event) => { resolve(String(event.data)); socket.close(); };
      socket.onerror = () => resolve("error");
      setTimeout(() => resolve("timeout"), 8000);
    });
    return { detached: [detached.status, Object.keys(detached.json)], suffix: publicUrl.replace(/^https:\/\/[^.]+/, "*"), status: page.status, readyMs: Date.now() - startedAt, body: await page.text(), xfo: page.headers.get("x-frame-options"), csp: page.headers.get("content-security-policy"), cookie: page.headers.get("set-cookie"), ws };
  });
  await check("ttl", async () => {
    const r = await api("PATCH", `/sandboxes/${main}`, { ttlSeconds: 3000 });
    return { status: r.status, code: r.json.code, archiveInMin: Math.round((new Date(r.json.sandbox?.archiveAfter) - Date.now()) / 60000) };
  });
  await check("network", async () => {
    const set = await api("PUT", `/sandboxes/${main}/network`, { mode: "allow", allow: ["github.com"] });
    let status;
    for (let i = 0; i < 20; i++) {
      status = (await must("GET", `/sandboxes/${main}/network`)).network;
      if (status.status === "enforced") break;
      await sleep(1000);
    }
    const r = await sh(main, "for u in https://github.com https://example.com http://169.254.169.254; do printf '%s %s\\n' $u $(curl -m 8 -s -o /dev/null -w '%{http_code}' $u); done");
    const page = await fetch(publicUrl, { signal: limit(10_000) });
    return { set: set.status, policy: status, out: r.out.split("\n"), previewStillWorks: page.status };
  });
  await check("listAndErrors", async () => {
    const list = await must("GET", "/sandboxes?label=eva.purpose=provider-spike");
    const unknown = await api("GET", "/sandboxes/bx_zzzzzzzz");
    const badKey = await fetch(`${BASE}/sandboxes`, { headers: { Authorization: "Bearer boat_bad" } });
    return { listed: list.sandboxes.length, allMine: list.sandboxes.every((s) => created.has(s.id)), fields: Object.keys(list.sandboxes[0] ?? {}), pageInfo: list.pageInfo, unknown: [unknown.status, unknown.json.code], badKey: badKey.status };
  });
}

const wanted = process.argv.slice(2);
const groups = Object.entries({ runtime, lifecycle, copies, access }).filter(
  ([name]) => wanted.length === 0 || wanted.includes(name),
);
try {
  await Promise.all(
    groups.map(([name, run]) =>
      check(`group:${name}`, async () => {
        const { id, ms } = await start({ type: "default", labels: LABEL, name: `eva-spike-${name}` });
        await run(id);
        return { createMs: ms };
      }),
    ),
  );
} finally {
  clearTimeout(deadline);
  const leftovers = [];
  const remove = async (name, path, headers) => {
    const r = await api("DELETE", path, undefined, headers, AbortSignal.timeout(20_000));
    if (!r.ok) leftovers.push([name, r.status, r.json.code]);
  };
  await Promise.all([
    ...[...created].map((id) => remove(id, `/sandboxes/${id}`, { "X-Ascii-Confirm-Delete": id })),
    ...[...savedSnapshots].map((name) => remove(name, `/saved-snapshots/${name}`, {})),
  ]);
  console.log("cleanup", JSON.stringify({ created: created.size, savedSnapshots: savedSnapshots.size, leftovers }));
  process.exit(leftovers.length === 0 ? 0 : 1);
}
