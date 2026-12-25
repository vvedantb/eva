import { api } from "@eva/backend";
import type { ConvexReactClient } from "convex/react";

const PING_SECONDS = 3;
const RESULT_SECONDS = 30;
const HANDSHAKE_SECONDS = 5;

type Link =
  | { kind: "down" }
  | { kind: "connecting"; socket: WebSocket; since: number }
  | { kind: "open"; socket: WebSocket }
  | { kind: "doubted"; socket: WebSocket; timer: ReturnType<typeof setTimeout> };

const askedVersion = /^\{"type":"ModifyQuerySet","baseVersion":\d+,"newVersion":(\d+)/;
const answeredVersion = /"endVersion":\{"querySet":(\d+)/;

function readVersion(pattern: RegExp, data: unknown): number | undefined {
  const match = typeof data === "string" ? pattern.exec(data.slice(0, 300)) : null;
  return match ? Number(match[1]) : undefined;
}

/**
 * Asks the server for a small reply. Any reply will do, an error too. `at`
 * makes each ping a new query. Convex answers a repeated one from memory, or
 * joins the one still in flight, and then sends nothing.
 */
export function pingServer(client: ConvexReactClient): void {
  client.query(api.connection.ping, { at: Date.now() }).catch(() => {});
}

/**
 * Finds a Convex socket that is dead but not closed. Convex itself waits 60 s,
 * and longer while a handshake it gave up on blocks the next one: a browser
 * runs one per host at a time, so a new socket closes the abandoned one.
 *
 * Call `wake` when a dead socket is likely: the network is back, or the app is
 * on screen again. `ping` asks the server for a small reply. Any frame, an
 * error too, proves the socket alive. Silence replaces it, at most once per
 * wake, because a new socket downloads every query again.
 *
 * How long silence must last:
 * - 3 s for a ping alone, plus the slowest answer so far on this socket. The
 *   server also sends large results nobody just asked for, and a ping waits
 *   behind them.
 * - 30 s while a query result is owed. The server sends a result as one frame,
 *   so 1 MB at 50 KB/s is 20 s of silence on a healthy socket. The same goes
 *   when the version numbers in Convex's messages cannot be read.
 * - 5 s for a handshake, which takes about 2 s at 400 ms round trip.
 *
 * Seconds are counted in timer ticks. After a freeze, the frames that waited
 * run before the next tick, so a busy or sleeping tab is not proof of death.
 *
 * If `ping` sends nothing, Convex is holding its messages for a sign-in token,
 * and there is no verdict.
 */
export function watchSocket(
  Base: typeof WebSocket,
  { ping, reconnectNow }: { ping: () => void; reconnectNow: () => void },
): { webSocketConstructor: typeof WebSocket; wake: () => void } {
  let link: Link = { kind: "down" };
  let asked = 0;
  let answered = 0;
  let owedSince = 0;
  let slowestAnswer = 0;
  let sends = 0;

  const settle = (next: Link) => {
    if (link.kind === "doubted") clearTimeout(link.timer);
    link = next;
  };

  const isCurrent = (socket: WebSocket) => link.kind !== "down" && link.socket === socket;

  const replace = (socket: WebSocket) => {
    settle({ kind: "down" });
    socket.dispatchEvent(
      Object.assign(new Event("close"), { code: 1001, reason: "DeadSocket" }),
    );
    Object.assign(socket, { onopen: null, onmessage: null, onerror: null, onclose: null });
    socket.close();
    reconnectNow();
  };

  const doubt = (socket: WebSocket, seconds: number) => {
    if (seconds === 0) return replace(socket);
    settle({ kind: "doubted", socket, timer: setTimeout(() => doubt(socket, seconds - 1), 1000) });
  };

  class WatchedSocket extends Base {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      const abandoned = link.kind === "down" ? null : link.socket;
      settle({ kind: "connecting", socket: this, since: Date.now() });
      asked = 0;
      answered = 0;
      slowestAnswer = 0;
      abandoned?.close();
      this.addEventListener("open", () => {
        if (isCurrent(this)) settle({ kind: "open", socket: this });
      });
      this.addEventListener("message", (event) => {
        if (!isCurrent(this)) return;
        settle({ kind: "open", socket: this });
        const version = readVersion(answeredVersion, event.data);
        if (version === undefined || version === answered) return;
        answered = version;
        if (asked <= answered) slowestAnswer = Math.max(slowestAnswer, Date.now() - owedSince);
      });
      this.addEventListener("close", () => this.leave());
    }

    private leave() {
      if (isCurrent(this)) settle({ kind: "down" });
    }

    override send(data: Parameters<WebSocket["send"]>[0]) {
      super.send(data);
      sends += 1;
      const version = readVersion(askedVersion, data);
      if (version === undefined) return;
      if (asked <= answered) owedSince = Date.now();
      asked = version;
    }

    override close(code?: number, reason?: string) {
      this.leave();
      super.close(code, reason);
    }
  }

  const wake = () => {
    switch (link.kind) {
      case "down":
      case "doubted":
        return;
      case "connecting": {
        const hung = Date.now() - link.since >= HANDSHAKE_SECONDS * 1000;
        return doubt(link.socket, hung ? 0 : HANDSHAKE_SECONDS);
      }
      case "open": {
        const { socket } = link;
        const owedOrUnreadable = asked === 0 || asked > answered;
        const patience =
          owedOrUnreadable ? RESULT_SECONDS : PING_SECONDS + Math.round(slowestAnswer / 1000);
        const before = sends;
        ping();
        if (sends > before) doubt(socket, Math.min(patience, RESULT_SECONDS));
      }
    }
  };

  return { webSocketConstructor: WatchedSocket, wake };
}
