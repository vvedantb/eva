"use node";

import { createHash, randomBytes } from "crypto";
import type { SandboxHandle, SandboxTerminal } from "./provider";

/** Reserved in every sandbox whose provider has no terminal of its own. */
export const TERMINAL_PORT = 17681;

const TOKEN_DIR = "/dev/shm/eva-terminal";
const SCRIPT_PATH = "/tmp/eva-terminal.py";
const LOG_PATH = "/tmp/eva-terminal.log";
const TOKEN_TTL_SECONDS = 60;
const START_ATTEMPTS = 40;

const SERVER_SOURCE = String.raw`
import base64, fcntl, hashlib, json, os, pty, select, signal, socketserver, struct, sys, termios, time

PORT, TOKEN_DIR, TOKEN_TTL, VERSION = int(sys.argv[1]), sys.argv[2], int(sys.argv[3]), sys.argv[4]
MAX_FRAME = 1 << 20
PING_SECONDS = 25


def redeem(token):
    path = os.path.join(TOKEN_DIR, hashlib.sha256(token.encode()).hexdigest())
    try:
        age = time.time() - os.stat(path).st_mtime
        os.unlink(path)
    except OSError:
        return False
    return age <= TOKEN_TTL


def frame(opcode, data):
    size = len(data)
    if size < 126:
        head = struct.pack("!BB", 0x80 | opcode, size)
    elif size < 65536:
        head = struct.pack("!BBH", 0x80 | opcode, 126, size)
    else:
        head = struct.pack("!BBQ", 0x80 | opcode, 127, size)
    return head + data


class Frames:
    def __init__(self):
        self.buffer = b""
        self.message = b""
        self.opcode = 0

    def feed(self, data):
        self.buffer += data
        while len(self.buffer) >= 2:
            first, second = self.buffer[0], self.buffer[1]
            size, at = second & 127, 2
            if size == 126:
                if len(self.buffer) < 4:
                    return
                size, at = struct.unpack("!H", self.buffer[2:4])[0], 4
            elif size == 127:
                if len(self.buffer) < 10:
                    return
                size, at = struct.unpack("!Q", self.buffer[2:10])[0], 10
            if size > MAX_FRAME or not second & 128:
                raise ValueError("bad frame")
            if len(self.buffer) < at + 4 + size:
                return
            mask = self.buffer[at:at + 4]
            body = self.buffer[at + 4:at + 4 + size]
            self.buffer = self.buffer[at + 4 + size:]
            body = bytes(b ^ mask[i & 3] for i, b in enumerate(body))
            opcode = first & 15
            if opcode >= 8:
                yield opcode, body
                continue
            if opcode:
                self.opcode, self.message = opcode, b""
            self.message += body
            if len(self.message) > MAX_FRAME:
                raise ValueError("message too large")
            if first & 128:
                yield self.opcode, self.message


def resize(fd, message):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", int(message["rows"]), int(message["cols"]), 0, 0))


def spawn(message):
    pid, fd = pty.fork()
    if pid == 0:
        env = dict(os.environ)
        env.update(entry.split("=", 1) for entry in message.get("env", []) if "=" in entry)
        try:
            os.chdir(message.get("cwd") or "/")
        except OSError:
            os.chdir("/")
        os.execvpe(message["command"], [message["command"], *message.get("args", [])], env)
    resize(fd, message)
    return pid, fd


def control(opcode, body):
    if opcode != 1:
        return None
    try:
        message = json.loads(body)
    except ValueError:
        return None
    return message if isinstance(message, dict) and message.get("type") in ("start", "resize") else None


class Handler(socketserver.StreamRequestHandler):
    def reply(self, status, body=b""):
        self.connection.sendall(b"HTTP/1.1 %s\r\nContent-Length: %d\r\nConnection: close\r\n\r\n%s" % (status, len(body), body))

    def handle(self):
        self.connection.settimeout(10)
        target = self.rfile.readline(8192).decode("latin1").split(" ")
        headers = {}
        while True:
            line = self.rfile.readline(8192).decode("latin1").strip()
            if not line:
                break
            name, _, value = line.partition(":")
            headers[name.lower()] = value.strip()
        path, _, query = (target[1] if len(target) > 1 else "/").partition("?")
        if path == "/health":
            return self.reply(b"200 OK", VERSION.encode())
        key = headers.get("sec-websocket-key")
        token = next((part[6:] for part in query.split("&") if part.startswith("token=")), "")
        if not key or not redeem(token):
            return self.reply(b"401 Unauthorized")
        accept = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest())
        self.connection.sendall(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + b"\r\n\r\n")
        self.connection.settimeout(None)
        pid = fd = None
        try:
            pid, fd = self.relay()
        except (OSError, ValueError, KeyError):
            pass

    def relay(self):
        sock, frames, pid, fd = self.connection, Frames(), None, None
        last_ping = time.time()
        try:
            while True:
                ready, _, _ = select.select([sock] + ([fd] if fd is not None else []), [], [], PING_SECONDS)
                if time.time() - last_ping >= PING_SECONDS:
                    last_ping = time.time()
                    sock.sendall(frame(9, b""))
                if fd is not None and fd in ready:
                    try:
                        data = os.read(fd, 65536)
                    except OSError:
                        data = b""
                    if not data:
                        _, status = os.waitpid(pid, 0)
                        pid = None
                        sock.sendall(frame(1, json.dumps({"type": "exit", "code": os.waitstatus_to_exitcode(status)}).encode()))
                        sock.sendall(frame(8, struct.pack("!H", 1000)))
                        return None, fd
                    sock.sendall(frame(2, data))
                if sock not in ready:
                    continue
                data = sock.recv(65536)
                if not data:
                    return pid, fd
                for opcode, body in frames.feed(data):
                    if opcode == 8:
                        return pid, fd
                    if opcode == 9:
                        sock.sendall(frame(10, body))
                    if opcode > 2:
                        continue
                    message = control(opcode, body)
                    if message and message["type"] == "start":
                        if pid is None:
                            pid, fd = spawn(message)
                    elif fd is None:
                        continue
                    elif message:
                        resize(fd, message)
                    else:
                        while body:
                            body = body[os.write(fd, body):]
        finally:
            if pid is not None:
                try:
                    os.kill(pid, signal.SIGHUP)
                except OSError:
                    pass


class Server(socketserver.ForkingTCPServer):
    allow_reuse_address = True
    max_children = 64
    request_queue_size = 32

    def handle_error(self, request, client_address):
        pass


Server(("0.0.0.0", PORT), Handler).serve_forever()
`.trimStart();

const SERVER_VERSION = createHash("sha256")
  .update(SERVER_SOURCE)
  .digest("hex")
  .slice(0, 16);

const HEALTH = `curl -fsS --max-time 2 http://127.0.0.1:${TERMINAL_PORT}/health 2>/dev/null`;

function issueTokenScript(tokenHash: string): string {
  return [
    `mkdir -p -m 700 ${TOKEN_DIR}`,
    `find ${TOKEN_DIR} -type f -mmin +2 -delete 2>/dev/null`,
    `( umask 077; : > ${TOKEN_DIR}/${tokenHash} )`,
  ].join("\n");
}

async function startServer(handle: SandboxHandle): Promise<void> {
  await handle.writeFile(SCRIPT_PATH, SERVER_SOURCE);
  await handle.exec(
    `pkill -f '[e]va-terminal.py ${TERMINAL_PORT}' 2>/dev/null; true`,
    { cwd: "/", timeoutSeconds: 10 },
  );
  await handle.execDetached(
    `exec python3 ${SCRIPT_PATH} ${TERMINAL_PORT} ${TOKEN_DIR} ${TOKEN_TTL_SECONDS} ${SERVER_VERSION} > ${LOG_PATH} 2>&1`,
    { cwd: "/" },
  );
  const started = await handle.exec(
    `for i in $(seq 1 ${START_ATTEMPTS}); do [ "$(${HEALTH})" = ${SERVER_VERSION} ] && exit 0; sleep 0.25; done; tail -n 20 ${LOG_PATH}; exit 1`,
    { cwd: "/", timeoutSeconds: 30 },
  );
  if (started.exitCode !== 0) {
    throw new Error(
      `The sandbox terminal did not start: ${started.output.slice(-1000)}`,
    );
  }
}

/**
 * A browser terminal for providers without one: a small WebSocket server in
 * the sandbox that speaks the same messages as Vercel's `openInteractive`, so
 * the web client needs no second protocol. The port is public, so each
 * connection spends a random token that is valid once, for one minute.
 */
export async function openServerTerminal(
  handle: SandboxHandle,
): Promise<SandboxTerminal> {
  const authToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(authToken).digest("hex");
  const health = await handle.exec(HEALTH, { cwd: "/", timeoutSeconds: 10 });
  if (health.output.trim() !== SERVER_VERSION) await startServer(handle);
  const [{ url }] = await Promise.all([
    handle.previewUrl(TERMINAL_PORT),
    handle.exec(issueTokenScript(tokenHash), { cwd: "/", timeoutSeconds: 10 }),
  ]);
  const wsUrl = new URL(url);
  wsUrl.protocol = "wss:";
  wsUrl.searchParams.set("token", authToken);
  return { protocol: "vercel", wsUrl: wsUrl.toString(), authToken };
}
