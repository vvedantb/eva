import { Resolver } from "node:dns/promises";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, rename, stat, writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { rootCertificates } from "node:tls";

const VERSION = "2026.12.2";
const RELEASE = `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}`;
const DOWNLOADS = {
  amd64: "758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2",
  arm64: "4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947",
};
const BINARY = `/tmp/cloudflared-${VERSION}`;
const CERTIFICATES = "/tmp/eva-certificates.pem";
const TUNNEL_ZONE = "trycloudflare.com";
const NAME_USUAL_MS = 2_500;
const NAME_POLL_MS = 400;
const NAME_KNOWN_MS = 12_000;
const READY_MS = 45_000;

type Tunnel = { process: ChildProcess; url: Promise<string> };

const tunnels = new Map<string, Tunnel>();
let download: Promise<void> | null = null;

async function downloadBinary(): Promise<void> {
  if (await stat(BINARY).then(() => true, () => false)) return;
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  const response = await fetch(`${RELEASE}/cloudflared-linux-${arch}`);
  if (!response.ok) throw new Error(`cloudflared download: ${response.status}`);
  const binary = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(binary).digest("hex") !== DOWNLOADS[arch]) {
    throw new Error("The download of cloudflared is not the file that Eva expects.");
  }
  await writeFile(CERTIFICATES, rootCertificates.join("\n"));
  await writeFile(`${BINARY}.part`, binary);
  await chmod(`${BINARY}.part`, 0o755);
  await rename(`${BINARY}.part`, BINARY);
}

function ready(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let log = "";
    const timer = globalThis.setTimeout(() => fail("no answer in time"), READY_MS);
    const fail = (reason: string) => {
      clearTimeout(timer);
      child.kill();
      reject(
        new Error(
          /\b429\b/.test(log)
            ? "Cloudflare refuses new tunnels from this network for now. Try again in some minutes."
            : `The tunnel did not start (${reason}): ${log.slice(-1_000)}`,
        ),
      );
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

async function zoneResolver(): Promise<Resolver> {
  const resolver = new Resolver({ timeout: 2_000, tries: 1 });
  const [nameServer] = await resolver.resolveNs(TUNNEL_ZONE);
  if (nameServer) resolver.setServers(await resolver.resolve4(nameServer));
  return resolver;
}

async function waitForName(host: string): Promise<void> {
  const giveUpAt = Date.now() + NAME_KNOWN_MS;
  const resolver = await zoneResolver();
  await setTimeout(NAME_USUAL_MS);
  while (Date.now() < giveUpAt) {
    if (await resolver.resolve4(host).then(() => true, () => false)) return;
    await setTimeout(NAME_POLL_MS);
  }
}

async function openedUrl(child: ChildProcess): Promise<string> {
  const url = await ready(child);
  await waitForName(new URL(url).host).catch(() => undefined);
  return url;
}

/**
 * A public address for one port of one chat. It lives as long as the runner
 * and the container; Eva's own proxy or token guards what is behind it. It is
 * returned once the zone's own name server knows it: any resolver that is
 * asked too early keeps the failed lookup for a minute.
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
    {
      stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, SSL_CERT_FILE: CERTIFICATES },
    },
  );
  child.on("exit", () => tunnels.delete(key));
  const tunnel = { process: child, url: openedUrl(child) };
  tunnels.set(key, tunnel);
  return await tunnel.url;
}

export function closeTunnels(name: string): void {
  for (const [key, tunnel] of tunnels) {
    if (key.startsWith(`${name}:`)) tunnel.process.kill();
  }
}
