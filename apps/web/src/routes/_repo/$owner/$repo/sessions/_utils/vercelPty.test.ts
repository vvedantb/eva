import { afterAll, expect, test } from "bun:test";
import { attachVercelPty } from "../_utils";

const server = Bun.serve({
  port: 0,
  fetch: (request, self) =>
    self.upgrade(request, { data: undefined }) ? undefined : new Response(null, { status: 400 }),
  websocket: {
    message(socket, message) {
      const frame = JSON.parse(String(message));
      if (frame.type !== "start") return;
      if (frame.cols === 1) {
        socket.send(JSON.stringify({ type: "exit", code: 127 }));
        return;
      }
      socket.send(new TextEncoder().encode("first "));
      socket.send(new TextEncoder().encode("second"));
      socket.send(JSON.stringify({ type: "exit", code: 3 }));
    },
  },
});
afterAll(() => server.stop(true));

async function run(cols: number): Promise<string[]> {
  const events: string[] = [];
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  await new Promise<void>((resolve) =>
    attachVercelPty(ws, {
      size: () => ({ cols, rows: 24 }),
      sessionName: "eva_test",
      onConnected: () => events.push("connected"),
      onOutput: (text) => events.push(text),
      onExit: (code) => {
        events.push(`exit ${code}`);
        resolve();
      },
    }),
  );
  ws.close();
  return events;
}

test("the first shell output is the handshake: Vercel sends no connected frame", async () => {
  expect(await run(80)).toEqual(["connected", "first ", "second", "exit 3"]);
});

test("a shell that exits before any output never counts as connected", async () => {
  expect(await run(1)).toEqual(["exit 127"]);
});
