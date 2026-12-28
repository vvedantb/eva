import { randomUUID } from "node:crypto";

const CONTROL = "https://api.agent37.com/v1";
const EXEC = "https://sandbox.agent37.app/v1";
const key = process.env.AGENT37_API_KEY;
if (!key) throw new Error("Set AGENT37_API_KEY");
const RUN = `eva-spike-${Date.now().toString(36)}`;
const created = new Set();
const templates = new Set();
const stopSignal = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => stopSignal.abort(new Error(signal)));
const deadline = setTimeout(() => stopSignal.abort(new Error("deadline")), 100_000);
const limit = (ms) => AbortSignal.any([AbortSignal.timeout(ms), stopSignal.signal]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(method, url, body, { headers = {}, signal = limit(60_000) } = {}) {
  const response = await fetch(url, {
    method,
    signal,
    headers: {
      ...(url.startsWith(EXEC) ? { "X-Agent37-Key": key } : { Authorization: `Bearer ${key}` }),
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
async function must(method, url, ...rest) {
  const result = await api(method, url, ...rest);
  if (!result.ok)
    throw new Error(`${method} ${url} -> ${result.status} ${JSON.stringify(result.json).slice(0, 400)}`);
  return result.json;
}
const read = (id) => must("GET", `${CONTROL}/instances/${id}`);
async function waitFor(id, state, timeoutMs = 90_000) {
  const startedAt = Date.now();
  for (;;) {
    const { status } = await read(id);
    if (status === state) return;
    if (status === "failed" || Date.now() - startedAt > timeoutMs)
      throw new Error(`${id} is ${status}, wanted ${state}`);
    await sleep(300);
  }
}
async function start(name, body, url = `${CONTROL}/instances`) {
  const startedAt = Date.now();
  const made = await must("POST", url, { name: `${RUN}-${name}`, ...body }, {
    headers: { "Idempotency-Key": randomUUID() },
  });
  created.add(made.id);
  const acceptedMs = Date.now() - startedAt;
  await waitFor(made.id, "running");
  const runningMs = Date.now() - startedAt;
  while ((await sh(made.id, "true")).code !== 0) {
    if (Date.now() - startedAt > 90_000) throw new Error("exec never worked");
    await sleep(300);
  }
  return { id: made.id, acceptedMs, runningMs, usableMs: Date.now() - startedAt };
}
async function sh(id, command, opts = {}) {
  const startedAt = Date.now();
  const r = await api("POST", `${EXEC}/instances/${id}/exec`, { command, user: "root", ...opts });
  const j = r.json;
  return { http: r.status, code: j.exit_code, out: (j.stdout ?? "").trim(), err: (j.stderr ?? "").trim(), ms: Date.now() - startedAt, j };
}
async function check(name, run) {
  let result;
  try {
    result = await run();
  } catch (error) {
    result = { FAILED: String(error.message ?? error).slice(0, 500) };
  }
  console.log(name, JSON.stringify(result));
}
async function lifecycleCall(id, action, state) {
  const startedAt = Date.now();
  await must("POST", `${CONTROL}/instances/${id}/${action}`);
  await waitFor(id, state);
  return Date.now() - startedAt;
}
const visit = (url, ms = 10_000) =>
  fetch(url, { signal: limit(ms) }).then(
    (r) => r.status,
    (e) => `no answer: ${e.cause?.code ?? e.message}`,
  );

const DIRS = ["/tmp/repo", "/tmp/claude-config", "/eva/repo", "/vercel/sandbox", "/root/.cache", "/eva-cache"];
const mark = `for d in ${DIRS.join(" ")}; do mkdir -p $d; echo x > $d/marker; done; echo x > /dev/shm/marker; nohup python3 -c 'import time; time.sleep(9999)' evaprobe >/dev/null 2>&1 & echo done`;
const look = `for d in ${DIRS.join(" ")} /dev/shm; do if [ -f $d/marker ]; then echo "$d kept"; else echo "$d LOST"; fi; done; if pgrep -f '[e]vaprobe' >/dev/null; then echo process-alive; else echo process-gone; fi`;
const lines = async (id, command) => (await sh(id, command)).out.split("\n");
const server = `cat > /root/srv.py <<'PY'
import sys,base64,hashlib,http.server
class H(http.server.BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def log_message(self,*a): pass
    def do_GET(self):
        k=self.headers.get("Sec-WebSocket-Key")
        if k:
            a=base64.b64encode(hashlib.sha1((k+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
            self.send_response(101)
            for n,v in (("Upgrade","websocket"),("Connection","Upgrade"),("Sec-WebSocket-Accept",a)): self.send_header(n,v)
            self.end_headers(); self.wfile.write(bytes([0x81,2])+b"ok"); self.wfile.flush(); self.rfile.read(1); return
        b=(" ".join(k+("="+v if "host" in k.lower() or "proto" in k.lower() else "") for k,v in self.headers.items())).encode()
        self.send_response(200); self.send_header("Set-Cookie","a=b; Secure; SameSite=None; Partitioned"); self.send_header("Content-Length",str(len(b))); self.end_headers(); self.wfile.write(b)
http.server.ThreadingHTTPServer(("0.0.0.0",int(sys.argv[1])),H).serve_forever()
PY`;
const serve = async (id) => {
  await sh(id, server);
  await sh(id, "python3 /root/srv.py 3000 > /tmp/srv.log 2>&1", { background: true });
  await sleep(1000);
};

async function runtime(id) {
  await check("system", async () => {
    const r = await sh(id, `. /etc/os-release; echo "$PRETTY_NAME | $(uname -r) | $(whoami) | $HOME | $(pwd) | cpu $(nproc) | $(free -m | awk '/Mem/{print $2}')MB | $(df -h / | tail -1) | shm $(df -h /dev/shm | tail -1 | awk '{print $2}') | pid1 $(ps -p1 -o comm=)"; for t in sudo bash node pnpm git jq gh tmux docker ffmpeg python3 curl claude codex Xvnc unzip; do printf "%s=%s " $t "$(command -v $t || echo none)"; done; echo; env | cut -d= -f1 | sort | tr '\\n' ' '`);
    const user = await sh(id, 'echo "$(whoami) $HOME"', { user: undefined });
    return { out: r.out.split("\n"), err: r.err, defaultUser: user.out };
  });
  await check("exec", async () => {
    const fail = await sh(id, "echo out; echo err >&2; exit 7");
    const bash = await sh(id, "bash -lc '[[ a == a ]] && echo bash-ok'");
    const bg = await sh(id, "sleep 30", { background: true });
    const times = [];
    for (let i = 0; i < 5; i++) times.push((await sh(id, "true")).ms);
    const big = await sh(id, "head -c 3000000 /dev/zero | tr '\\0' x");
    return { fail: [fail.http, fail.code, fail.out, fail.err], bash: bash.out, bg: bg.j, times, big: [big.out.length, big.j.truncated] };
  });
  await check("writeFile", async () => {
    const chunk = "A".repeat(700_000);
    const ok = await sh(id, `mkdir -p /vercel/sandbox; printf '%s' '${chunk}' | base64 -d > /vercel/sandbox/f; stat -c %s /vercel/sandbox/f`);
    const over = await sh(id, `printf '%s' '${"A".repeat(1_100_000)}' | wc -c`);
    return { ok: [ok.http, ok.out, ok.err.slice(0, 200)], ms: ok.ms, over: [over.http, over.j.error?.code ?? over.out ?? over.j] };
  });
  await check("toolsAndDocker", async () => {
    const [clone, docker] = await Promise.all([
      sh(id, "command -v git >/dev/null || (apt-get update -qq && apt-get install -y -qq git) >/dev/null 2>&1; git clone -q --depth 1 https://github.com/vercel/ms.git /tmp/ms; ls /tmp/ms | wc -l"),
      sh(id, "for i in $(seq 40); do docker info >/dev/null 2>&1 && break; sleep 1; done; docker run --rm hello-world | grep Hello; docker info 2>/dev/null | grep -E 'Storage|Root Dir'"),
    ]);
    const swap = await sh(id, "for f in /swp /root/swp /root/docker/swp; do findmnt -no FSTYPE,SOURCE -T $(dirname $f); fallocate -l 256M $f && chmod 600 $f && mkswap $f >/dev/null && swapon $f 2>&1 && echo $f swap-ok && swapoff $f; rm -f $f; done; dd if=/dev/zero of=/root/swp2 bs=1M count=64 status=none; chmod 600 /root/swp2; mkswap /root/swp2 >/dev/null; L=$(losetup -f --show /root/swp2) && swapon $L && echo loop-swap-ok && swapoff $L; losetup -d $L; rm -f /root/swp2");
    const bind = await sh(id, "mkdir -p /eva/b /tmp/b && mount --bind /eva/b /tmp/b && echo bind-ok");
    return { clone: clone.out, cloneErr: clone.err.slice(0, 200), cloneMs: clone.ms, docker: docker.out.split("\n"), dockerErr: docker.err.slice(-200), dockerMs: docker.ms, swap: swap.out, swapErr: swap.err, bind: bind.out || bind.err };
  });
}

async function lifecycle(id) {
  await check("prepare", async () => (await sh(id, mark)).out);
  await serve(id);
  const { url } = await must("POST", `${CONTROL}/instances/${id}/public-ports`, { port: 3000 });
  await check("sleep", async () => {
    const ms = await lifecycleCall(id, "sleep", "sleeping");
    const { auto_wake } = await read(id);
    const preview = await visit(url);
    const afterPreview = (await read(id)).status;
    const execAt = Date.now();
    const exec = await sh(id, "echo hi");
    const execWakeMs = Date.now() - execAt;
    return { ms, execWakeMs, auto_wake, preview, afterPreview, exec: [exec.http, exec.j.error ?? exec.out], afterExec: (await read(id)).status };
  });
  await check("wake", async () => ({ ms: await lifecycleCall(id, "start", "running"), seen: await lines(id, look), sameUrl: await visit(url) }));
  await check("stop", async () => {
    const ms = await lifecycleCall(id, "stop", "stopped");
    const exec = await sh(id, "echo hi");
    return { ms, exec: [exec.http, exec.j.error], preview: await visit(url), stillStopped: (await read(id)).status };
  });
  await check("coldStart", async () => ({ ms: await lifecycleCall(id, "start", "running"), seen: await lines(id, look) }));
}

async function copies(id) {
  await check("copyPrepare", async () => (await sh(id, `${mark}; echo exact > /eva/repo/exact`)).out);
  await Promise.all([
    check("fork", async () => {
      const f = await start("fork", {}, `${CONTROL}/instances/${id}/fork`);
      return { ...f, seen: await lines(f.id, `${look}; cat /eva/repo/exact`) };
    }),
    check("snapshot", async () => {
      const name = `${RUN}-snap`;
      const startedAt = Date.now();
      await must("POST", `${CONTROL}/instances/${id}/snapshot`, { name });
      templates.add(name);
      const acceptedMs = Date.now() - startedAt;
      const f = await start("from-snap", { template: name, auto_wake: false });
      const seen = await lines(f.id, `${look}; cat /eva/repo/exact`);
      let status;
      do {
        status = (await must("GET", `${CONTROL}/templates/${name}`)).status;
        if (status !== "saving") break;
        await sleep(1000);
      } while (Date.now() - startedAt < 70_000);
      return { acceptedMs, readyMs: Date.now() - startedAt, status, boot: f, seen };
    }),
  ]);
}

async function access(id) {
  await check("preview", async () => {
    await serve(id);
    const { url } = await must("POST", `${CONTROL}/instances/${id}/public-ports`, { port: 3000 });
    const startedAt = Date.now();
    let page = await fetch(url, { signal: limit(10_000) });
    while (!page.ok && Date.now() - startedAt < 20_000) {
      await sleep(500);
      page = await fetch(url, { signal: limit(10_000) });
    }
    const ws = await new Promise((resolve) => {
      const socket = new WebSocket(url.replace("https", "wss"));
      socket.onmessage = (event) => resolve(String(event.data));
      socket.onerror = () => resolve("error");
      setTimeout(() => resolve("timeout"), 8000);
    });
    return { status: page.status, readyMs: Date.now() - startedAt, body: (await page.text()), xfo: page.headers.get("x-frame-options"), csp: page.headers.get("content-security-policy"), cookie: page.headers.get("set-cookie"), ws };
  });
  await check("network", async () => {
    const set = await api("PATCH", `${CONTROL}/instances/${id}`, { network: { allow: ["github.com"] } });
    const seen = await lines(id, "for u in https://github.com https://example.com http://169.254.169.254; do echo $u $(curl -m 8 -s -o /dev/null -w '%{http_code}' $u); done");
    return { set: set.status, seen };
  });
  await check("listAndErrors", async () => {
    const list = await must("GET", `${CONTROL}/instances`);
    const unknown = await api("GET", `${CONTROL}/instances/zzzzzzzzzz`);
    const template = await api("POST", `${CONTROL}/instances`, { template: "eva-does-not-exist", type: "vm" });
    const badKey = await fetch(`${CONTROL}/instances`, { headers: { Authorization: "Bearer sk_live_bad" } });
    return { fields: Object.keys(list.data[0] ?? {}), metadata: (await read(id)).metadata, unknown: [unknown.status, unknown.json.error?.code], missingTemplate: [template.status, template.json.error?.code], badKey: badKey.status };
  });
}

const wanted = process.argv.slice(2);
const groups = Object.entries({ runtime, lifecycle, copies, access }).filter(
  ([name]) => wanted.length === 0 || wanted.includes(name),
);
const VM = {
  type: "vm",
  template: "agent37-ubuntu",
  resources: { cpu: 2, memory: 4, disk: 12 },
  auto_wake: false,
  auto_sleep: true,
  idle_timeout_seconds: 300,
  metadata: { "eva.purpose": "provider-spike" },
};
let failed = false;
try {
  await Promise.all(
    groups.map(([name, run]) =>
      check(`group:${name}`, async () => {
        const made = await start(name, VM);
        await run(made.id);
        return made;
      }),
    ),
  );
} finally {
  clearTimeout(deadline);
  const remove = async (name, url) => {
    const r = await api("DELETE", url, undefined, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) {
      failed = true;
      console.log("NOT DELETED", name, r.status, JSON.stringify(r.json));
    }
  };
  await Promise.all([...created].map((id) => remove(id, `${CONTROL}/instances/${id}`)));
  await Promise.all([...templates].map((name) => remove(name, `${CONTROL}/templates/${name}`)));
  console.log("cleanup", created.size, "instances", templates.size, "templates");
  process.exit(failed ? 1 : 0);
}
