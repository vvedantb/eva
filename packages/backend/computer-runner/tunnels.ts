import { spawn, type ChildProcess } from "node:child_process";
import { chmod, rename, stat, writeFile } from "node:fs/promises";

const BINARY = "/tmp/cloudflared";
const RELEASE = "https://github.com/cloudflare/cloudflared/releases/latest/download";
const READY_MS = 45_000;

type Tunnel = { process: ChildProcess; url: Promise<string> };

const tunnels = new Map<string, Tunnel>();
let download: Promise<void> | null = null;

async function downloadBinary(): Promise<void> {
  if (await stat(BINARY).then(() => true, () => false)) return;
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  const response = await fetch(`${RELEASE}/cloudflared-linux-${arch}`);
  if (!response.ok) throw new Error(`cloudflared download: ${response.status}`);
  await writeFile(`${BINARY}.part`, Buffer.from(await response.arrayBuffer()));
  await chmod(`${BINARY}.part`, 0o755);
  await rename(`${BINARY}.part`, BINARY);
}

function ready(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let log = "";
    const timer = setTimeout(() => fail("no answer in time"), READY_MS);
    const fail = (reason: string) => {
      clearTimeout(timer);
      child.kill();
      reject(new Error(`The tunnel did not start (${reason}): ${log.slice(-300)}`));
    };
    child.on("error", (error) => fail(error.message));
    child.on("exit", (code) => fail(`exit ${code}`));
    child.stderr?.on("data", (chunk: Buffer) => {
      log = (log + chunk.toString("utf8")).slice(-8_000);
      const url = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(log)?.[0];
      if (url && log.includes("Registered tunnel connection")) {
        clearTimeout(timer);
        resolve(url);
      }
    });
  });
}

/**
 * A public address for one port of one chat. It lives as long as the runner
 * and the container; Eva's own proxy or token guards what is behind it.
 */
export async function openTunnel(name: string, port: number): Promise<string> {
  const key = `${name}:${port}`;
  const known = tunnels.get(key);
  if (known) return await known.url;
  download ??= downloadBinary().catch((error) => {
    download = null;
    throw error;
  });
  await download;
  const raced = tunnels.get(key);
  if (raced) return await raced.url;
  const child = spawn(
    BINARY,
    ["tunnel", "--no-autoupdate", "--url", `http://${name}:${port}`],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  child.on("exit", () => tunnels.delete(key));
  const tunnel = { process: child, url: ready(child) };
  tunnels.set(key, tunnel);
  return await tunnel.url;
}

export function closeTunnels(name: string): void {
  for (const [key, tunnel] of tunnels) {
    if (key.startsWith(`${name}:`)) tunnel.process.kill();
  }
}
