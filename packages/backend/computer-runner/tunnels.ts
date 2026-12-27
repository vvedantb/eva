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
const CONNECTED = "Registered tunnel connection";
const NAME_USUAL_MS = 2_500;
const NAME_POLL_MS = 400;
const NAME_KNOWN_MS = 12_000;
const READY_MS = 45_000;
const RESTART_MS = 5_000;

type Tunnel = { process: ChildProcess; url: Promise<string> };

const tunnels = new Map<string, Tunnel>();
const knownHosts = new Set<string>();
let download: Promise<void> | null = null;
let lastingTunnel: Promise<void> | null = null;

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

async function haveBinary(): Promise<void> {
  download ??= downloadBinary().catch((error) => {
    download = null;
    throw error;
  });
  await download;
}

function startBinary(args: string[], env: Record<string, string> = {}): ChildProcess {
  return spawn(BINARY, ["tunnel", "--no-autoupdate", ...args], {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, ...env, SSL_CERT_FILE: CERTIFICATES },
  });
}

function logOnceConnected(child: ChildProcess): Promise<string> {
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
      if (log.includes(CONNECTED)) {
        clearTimeout(timer);
        resolve(log);
      }
    });
  });
}

async function zoneResolver(zone: string): Promise<Resolver> {
  const resolver = new Resolver({ timeout: 2_000, tries: 1 });
  const [nameServer] = await resolver.resolveNs(zone);
  if (nameServer) resolver.setServers(await resolver.resolve4(nameServer));
  return resolver;
}

async function waitForName(host: string): Promise<void> {
  if (knownHosts.has(host)) return;
  const giveUpAt = Date.now() + NAME_KNOWN_MS;
  const resolver = await zoneResolver(host.slice(host.indexOf(".") + 1));
  await setTimeout(NAME_USUAL_MS);
  while (Date.now() < giveUpAt) {
    if (await resolver.resolve4(host).then(() => true, () => false)) {
      knownHosts.add(host);
      return;
    }
    await setTimeout(NAME_POLL_MS);
  }
}

async function openedUrl(child: ChildProcess): Promise<string> {
  const log = await logOnceConnected(child);
  const url = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(log)?.[0];
  if (!url) throw new Error(`The tunnel has no address: ${log.slice(-1_000)}`);
  await waitForName(new URL(url).host).catch(() => undefined);
  return url;
}

/**
 * A public address for one port of one chat, for an Eva without a domain for
 * lasting ones. It lives as long as the runner and the container; Eva's own
 * proxy or token guards what is behind it. It is returned once the zone's own
 * name server knows it: any resolver that is asked too early keeps the failed
 * lookup for a minute.
 */
export async function openTunnel(name: string, port: number): Promise<string> {
  const key = `${name}:${port}`;
  const known = tunnels.get(key);
  if (known) return await known.url;
  await haveBinary();
  const raced = tunnels.get(key);
  if (raced) return await raced.url;
  const child = startBinary(["--url", `http://${name}:${port}`]);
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

async function startLastingTunnel(token: string): Promise<{ ended: Promise<void> }> {
  await haveBinary();
  const child = startBinary(["run"], { TUNNEL_TOKEN: token });
  const ended = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  await logOnceConnected(child);
  return { ended };
}

/**
 * Keeps the computer's own tunnel up, which carries all its lasting addresses.
 * Cloudflare sends their traffic to the proxy.
 */
export function keepLastingTunnel(token: string): void {
  const started = startLastingTunnel(token);
  lastingTunnel = started.then(() => undefined);
  void started
    .then(({ ended }) => ended)
    .catch((error) => console.error(`tunnel: ${error}`))
    .then(() => setTimeout(RESTART_MS))
    .then(() => keepLastingTunnel(token));
}

export async function openLastingAddress(host: string): Promise<string> {
  if (!lastingTunnel) throw new Error("This computer has no tunnel for lasting addresses.");
  await lastingTunnel;
  await waitForName(host).catch(() => undefined);
  return `https://${host}`;
}
