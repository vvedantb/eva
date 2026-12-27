import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { connect } from "node:net";
import type { Duplex } from "node:stream";
import { pipeline } from "node:stream";

export interface Upstream {
  host: string;
  port: number;
}
const NO_TIME_LIMIT = 0;

type FindUpstream = (host: string) => Promise<Upstream | null>;

function fail(outgoing: ServerResponse): void {
  if (outgoing.headersSent) outgoing.destroy();
  else outgoing.writeHead(502).end();
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function requestHead(incoming: IncomingMessage): string {
  const lines = [`${incoming.method} ${incoming.url} HTTP/1.1`];
  for (let at = 0; at < incoming.rawHeaders.length; at += 2) {
    lines.push(`${incoming.rawHeaders[at]}: ${incoming.rawHeaders[at + 1]}`);
  }
  return `${lines.join("\r\n")}\r\n\r\n`;
}

/**
 * Takes the traffic of all lasting addresses from the tunnel, and sends each
 * request to the port that its address names. Only this container can reach it.
 */
export async function startProxy(find: FindUpstream, port: number): Promise<void> {
  const forward = async (incoming: IncomingMessage, outgoing: ServerResponse) => {
    const upstream = await find(incoming.headers.host ?? "");
    if (!upstream) return void outgoing.writeHead(404).end();
    const onward = request({
      ...upstream,
      method: incoming.method,
      path: incoming.url,
      headers: incoming.headers,
    });
    onward.on("response", (answer) => {
      outgoing.writeHead(answer.statusCode ?? 502, answer.statusMessage, answer.headers);
      outgoing.flushHeaders();
      pipeline(answer, outgoing, () => undefined);
    });
    onward.on("error", () => fail(outgoing));
    outgoing.on("close", () => onward.destroy());
    incoming.pipe(onward);
  };

  const server = createServer((incoming, outgoing) => {
    forward(incoming, outgoing).catch(() => fail(outgoing));
  });
  server.on("upgrade", (incoming, socket, head) => {
    socket.on("error", () => socket.destroy());
    find(incoming.headers.host ?? "").then(
      (upstream) => {
        if (!upstream) return refuse(socket, "404 Not Found");
        const onward = connect(upstream, () => {
          onward.write(requestHead(incoming));
          onward.write(head);
          pipeline(socket, onward, socket, () => undefined);
        });
        onward.on("error", () => socket.destroy());
      },
      () => refuse(socket, "502 Bad Gateway"),
    );
  });
  server.requestTimeout = NO_TIME_LIMIT;
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
}
