import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { computerHostLabel, readComputerHost } from "@eva/shared/computerProtocol";
import { startProxy } from "../computer-runner/proxy";
import { RUNNER_CODE_PATH } from "../convex/_computers/runnerPath";
import {
  COMPUTER_RUNNER_LOADER,
  COMPUTER_RUNNER_SCRIPT,
} from "../convex/_computers/runnerScript.generated";
import { COMPUTER_RUNNER_VERSION } from "../convex/_computers/runnerVersion.generated";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

function portOf(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The server has no port");
  return address.port;
}

const listen = (server: Server) =>
  new Promise<number>((done) => server.listen(0, "127.0.0.1", () => done(portOf(server))));

describe("a new version of the connector", () => {
  const folder = mkdtempSync(join(tmpdir(), "eva-connector-"));
  let served = "";
  const eva = createServer((incoming, outgoing) => {
    outgoing.end(incoming.url === RUNNER_CODE_PATH ? served : "");
  });
  let site = "";

  beforeAll(async () => {
    site = `http://127.0.0.1:${await listen(eva)}`;
  });
  afterAll(() => {
    eva.close();
    rmSync(folder, { recursive: true, force: true });
  });

  async function working(version: string): Promise<string> {
    const entry = join(folder, `${version}.ts`);
    const versions = JSON.stringify(resolve(import.meta.dir, "../computer-runner/versions.ts"));
    writeFileSync(
      entry,
      `import { trust } from ${versions}; trust("${version}"); console.log("works: ${version}"); process.exit(0);`,
    );
    const built = await Bun.build({ entrypoints: [entry], target: "node" });
    return (await built.outputs[0]?.text()) ?? "";
  }

  async function startConnector(version: string, code: string, download = code): Promise<string> {
    served = download;
    const loader = join(folder, "loader.mjs");
    expect(COMPUTER_RUNNER_LOADER).toContain(sha256(COMPUTER_RUNNER_SCRIPT));
    writeFileSync(
      loader,
      COMPUTER_RUNNER_LOADER.replaceAll(sha256(COMPUTER_RUNNER_SCRIPT), sha256(code)).replaceAll(
        COMPUTER_RUNNER_VERSION,
        version,
      ),
    );
    const child = Bun.spawn(["node", loader], {
      env: { ...process.env, TMPDIR: folder, TEMP: folder, TMP: folder, EVA_SITE: site },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, problems] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return out + problems;
  }

  test("gives way to the last one that worked, until a later one works", async () => {
    const [one, three] = await Promise.all([working("one"), working("three")]);
    expect(await startConnector("one", one)).toContain("works: one");

    const broken = 'throw new Error("two is broken")';
    for (let tries = 0; tries < 3; tries += 1) {
      expect(await startConnector("two", broken)).toContain("two is broken");
    }
    expect(await startConnector("two", broken)).toContain("works: one");
    expect(await startConnector("two", broken)).toContain("works: one");

    expect(await startConnector("three", three)).toContain("works: three");
  }, 30_000);

  test("does not run when its download is not the file that Eva means", async () => {
    const four = await working("four");
    const output = await startConnector("four", four, `${four}\n`);
    expect(output).toContain("damaged");
    expect(output).not.toContain("works");
  }, 30_000);
});

describe("the lasting address of a port", () => {
  const TOKEN = "a".repeat(64);
  const seen: string[] = [];
  const app = createServer((incoming, outgoing) => {
    seen.push(incoming.headers.host ?? "");
    outgoing.setHeader("set-cookie", ["a=1", "b=2"]);
    incoming.on("data", (chunk) => outgoing.write(chunk));
    incoming.on("end", () => outgoing.end("!"));
  });
  app.on("upgrade", (_incoming, socket) => {
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: echo\r\nConnection: Upgrade\r\n\r\n");
    socket.on("data", (chunk) => socket.write(chunk));
    socket.on("end", () => socket.end());
  });
  let host = "";
  let proxyPort = 0;

  beforeAll(async () => {
    const appPort = await listen(app);
    host = `${await computerHostLabel(TOKEN, "eva-folder-abc123", appPort)}.example.dev`;
    const free = createServer();
    proxyPort = await listen(free);
    await new Promise((done) => free.close(done));
    await startProxy(async (given) => {
      const target = await readComputerHost(TOKEN, given);
      return target && { host: "127.0.0.1", port: target.port };
    }, proxyPort);
  });
  afterAll(() => {
    app.close();
  });

  function send(to: string, body: string) {
    return new Promise<{ status?: number; cookies?: string[]; text: string }>((done, fail) => {
      const call = request(
        { host: "127.0.0.1", port: proxyPort, method: "POST", headers: { host: to } },
        async (answer) => {
          let text = "";
          for await (const chunk of answer) text += chunk;
          done({ status: answer.statusCode, cookies: answer.headers["set-cookie"], text });
        },
      );
      call.on("error", fail);
      call.end(body);
    });
  }

  test("carries requests and WebSockets to the port that Eva signed", async () => {
    expect(await send(host, "hello")).toEqual({ status: 200, cookies: ["a=1", "b=2"], text: "hello!" });
    expect(seen).toEqual([host]);

    const echoed = await new Promise<string>((done, fail) => {
      let text = "";
      const socket = connect(proxyPort, "127.0.0.1", () => {
        socket.write(`GET / HTTP/1.1\r\nHost: ${host}\r\nUpgrade: echo\r\nConnection: Upgrade\r\n\r\n`);
      });
      socket.on("error", fail);
      socket.on("data", (chunk) => {
        text += chunk;
        if (text.endsWith("\r\n\r\n")) socket.write("ping");
        if (text.endsWith("ping")) socket.end();
      });
      socket.on("close", () => done(text));
    });
    expect(echoed).toStartWith("HTTP/1.1 101");
    expect(echoed).toEndWith("ping");
  });

  test("opens no port that Eva did not sign", async () => {
    const otherPort = host.replace(/-\d+-/, "-22-");
    const otherToken = `${await computerHostLabel("b".repeat(64), "eva-folder-abc123", 22)}.example.dev`;
    for (const wrong of [otherPort, otherToken, "localhost"]) {
      expect((await send(wrong, "")).status).toBe(404);
    }
    expect(seen).toEqual([host]);
  });
});
