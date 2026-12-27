import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { RUNNER_CODE_PATH } from "../convex/_computers/runnerPath";
import {
  COMPUTER_RUNNER_LOADER,
  COMPUTER_RUNNER_SCRIPT,
} from "../convex/_computers/runnerScript.generated";
import { hasLargeFreeFile } from "../computer-runner/diskFile";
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

describe("the disk file of Eva's Linux on Windows", () => {
  const GB = 1024 ** 3;

  test("is too large only when it can shrink and much of it is free, also after it grew", async () => {
    const folder = mkdtempSync(join(tmpdir(), "eva-disk-"));
    const file = join(folder, "disk-size");
    const told = (size: number) => writeFileSync(file, `${size}\n`);
    const { blocks, bfree, bsize } = statfsSync(folder);
    const used = (blocks - bfree) * bsize;
    expect(await hasLargeFreeFile(folder)).toBe(false);
    told(used + 30 * GB);
    expect(await hasLargeFreeFile(folder)).toBe(true);
    told(used + 10 * GB);
    expect(await hasLargeFreeFile(folder)).toBe(false);
    told(0);
    expect(await hasLargeFreeFile(folder)).toBe(false);
    expect(Number(readFileSync(file, "utf8"))).toBeGreaterThan(used - GB);
    rmSync(folder, { recursive: true });
  });
});
