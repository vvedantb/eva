import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { pingServer, watchSocket } from "@eva/shared/socketWatch";
import { ConvexReactClient } from "convex/react";

const sockets: Array<FakeSocket> = [];

class FakeSocket extends WebSocket {
  closed = false;
  constructor() {
    super("ws://127.0.0.1:9");
    sockets.push(this);
  }
  sent: Array<string> = [];
  override send(data: string) {
    this.sent.push(data);
  }
  override close() {
    this.closed = true;
  }
  frame(data: string) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

const askFor = (version: number) =>
  `{"type":"ModifyQuerySet","baseVersion":${version - 1},"newVersion":${version},"modifications":[]}`;
const answer = (version: number) =>
  `{"type":"Transition","startVersion":{"querySet":0,"identity":0,"ts":"A="},"endVersion":{"querySet":${version},"identity":0,"ts":"A="},"modifications":[]}`;

function setUp({ signedIn = true, ask = askFor } = {}) {
  let version = 0;
  let reconnects = 0;
  const { webSocketConstructor: Socket, wake } = watchSocket(FakeSocket, {
    ping: () => {
      if (signedIn) sendAsk();
    },
    reconnectNow: () => {
      reconnects += 1;
      connect();
    },
  });
  let current: WebSocket;
  const connect = () => {
    current = new Socket("ws://test");
  };
  const sendAsk = () => current.send(ask(++version));
  connect();
  return { wake, connect, sendAsk, version: () => version, reconnects: () => reconnects };
}

const open = () => sockets.at(-1)?.dispatchEvent(new Event("open"));
const load = ({ sendAsk, version }: ReturnType<typeof setUp>) => {
  open();
  sendAsk();
  sockets.at(-1)?.frame(answer(version()));
};
const seconds = (n: number) => jest.advanceTimersByTime(n * 1000);

beforeEach(() => {
  sockets.length = 0;
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("watchSocket", () => {
  test("replaces a silent socket once per wake and tells Convex it closed", () => {
    const app = setUp();
    const { wake, reconnects } = app;
    load(app);
    const reasons: Array<unknown> = [];
    const [first] = sockets;
    first?.addEventListener("close", (event) => reasons.push(event.reason));
    wake();
    wake();
    seconds(2.9);
    expect(reconnects()).toBe(0);
    seconds(0.2);
    expect(reconnects()).toBe(1);
    expect(reasons).toEqual(["DeadSocket"]);
    expect(first?.closed).toBe(true);
    seconds(120);
    expect(reconnects()).toBe(1);
  });

  test("keeps a socket that sends any frame, an error too", () => {
    const { wake, reconnects } = setUp();
    open();
    for (const reply of [answer(1), '{"type":"Ping"}', '{"type":"FatalError","error":"x"}']) {
      wake();
      seconds(2);
      sockets[0]?.frame(reply);
      seconds(60);
    }
    expect(reconnects()).toBe(0);
  });

  test("waits 30 s while a query result is owed", () => {
    const { wake, sendAsk, reconnects } = setUp();
    open();
    sendAsk();
    sendAsk();
    sockets[0]?.frame(answer(1));
    wake();
    seconds(29);
    expect(reconnects()).toBe(0);
    seconds(2);
    expect(reconnects()).toBe(1);
  });

  test("waits 30 s when it cannot read the version numbers", () => {
    const { wake, reconnects } = setUp({ ask: () => '{"changed":1}' });
    open();
    wake();
    seconds(29);
    expect(reconnects()).toBe(0);
    seconds(2);
    expect(reconnects()).toBe(1);
  });

  test("gives a ping the time this socket's slowest answer took", () => {
    const { wake, sendAsk, reconnects } = setUp();
    open();
    sendAsk();
    seconds(20);
    sockets[0]?.frame(answer(1));
    wake();
    seconds(22);
    expect(reconnects()).toBe(0);
    seconds(2);
    expect(reconnects()).toBe(1);
  });

  test("replaces a handshake at once when it has run for 5 s, and otherwise waits", () => {
    const { wake, reconnects } = setUp();
    wake();
    seconds(4);
    expect(reconnects()).toBe(0);
    open();
    seconds(60);
    expect(reconnects()).toBe(0);

    const hung = setUp();
    seconds(6);
    hung.wake();
    expect(hung.reconnects()).toBe(1);
  });

  test("gives no verdict while Convex holds its messages", () => {
    const { wake, reconnects } = setUp({ signedIn: false });
    open();
    wake();
    seconds(60);
    expect(reconnects()).toBe(0);
  });

  test("closes a handshake Convex gave up on, and its late events change nothing", () => {
    const app = setUp();
    const { wake, connect, reconnects } = app;
    connect();
    expect(sockets.map((socket) => socket.closed)).toEqual([true, false]);
    load(app);
    wake();
    sockets[0]?.frame(answer(9));
    sockets[0]?.dispatchEvent(new Event("close"));
    seconds(4);
    expect(reconnects()).toBe(1);
  });
});

describe("pingServer", () => {
  const ZERO = "AAAAAAAAAAA=";
  const connectClient = () => {
    const client = new ConvexReactClient("https://test.convex.cloud", {
      webSocketConstructor: FakeSocket,
      unsavedChangesWarning: false,
      logger: false,
    });
    pingServer(client);
    open();
    const asks = () => sockets[0]?.sent.filter((data) => data.includes("connection:ping")).length;
    return { client, asks };
  };

  test("asks again while an earlier ping has no answer", () => {
    const { client, asks } = connectClient();
    expect(asks()).toBe(1);
    seconds(1);
    pingServer(client);
    expect(asks()).toBe(2);
    void client.close();
  });

  test("asks again before the server has dropped an answered ping", () => {
    const { client, asks } = connectClient();
    const version = (querySet: number) => ({ querySet, identity: 0, ts: ZERO });
    sockets[0]?.frame(
      JSON.stringify({
        type: "Transition",
        startVersion: version(0),
        endVersion: version(1),
        modifications: [{ type: "QueryUpdated", queryId: 0, value: null, logLines: [], journal: null }],
      }),
    );
    seconds(1);
    pingServer(client);
    expect(asks()).toBe(2);
    void client.close();
  });
});
