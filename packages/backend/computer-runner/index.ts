import { hostname } from "node:os";
import { ConvexClient } from "convex/browser";
import {
  COMPUTER_HEARTBEAT_MS,
  COMPUTER_PROXY_PORT,
  computerRequestSchema,
  computerTunnelKeySchema,
  openFromComputer,
  readComputerHost,
  sealForComputer,
  type ComputerReply,
} from "@eva/shared/computerProtocol";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { ANSWER_PATH } from "../convex/_computers/runnerPath";
import * as docker from "./docker";
import { SITE, endLink, required, takeLinkName } from "./link";
import { messageOf, perform } from "./perform";
import { startProxy } from "./proxy";
import { keepLastingTunnel } from "./tunnels";
import { currentUsage, keepMeasuringDisk, measureDisk } from "./usage";
import { isRefused, trust } from "./versions";

declare const RUNNER_VERSION: string;

const INLINE_REPLY_BYTES = 900_000;
const FIRST_RETRY_MS = 60_000;
const MAX_RETRY_MS = 30 * 60_000;

type Inbox = FunctionReturnType<typeof api.computers.inbox>;
type Setup =
  | { kind: "preparing" }
  | { kind: "ready" }
  | { kind: "failed"; error: string };

const token = required("EVA_TOKEN");
const self = hostname();
const client = new ConvexClient(required("EVA_URL"));
const seen = new Set<Id<"computerCommands">>();
let running = 0;
let computerId: string | null = null;
let setup: Setup = { kind: "preparing" };
let retryMs = FIRST_RETRY_MS;
let heardFromEva = false;
let refused: string | undefined;
let tunnelToken: string | null = null;
const onNetworkOf = new Map<string, Promise<void>>();

async function prepare(): Promise<void> {
  try {
    await takeLinkName(docker.call, self);
    console.log("Preparing the sandbox image. The first time takes some minutes.");
    await docker.ensureImage();
    setup = { kind: "ready" };
    console.log("Ready.");
    void measureDisk();
  } catch (error) {
    setup = { kind: "failed", error: messageOf(error).slice(0, 500) };
    console.error(setup.error);
    setTimeout(() => {
      prepared = prepare();
    }, retryMs);
    retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
  }
  await beat();
}

let prepared = prepare();

async function beat(): Promise<void> {
  try {
    const [system, usage] = await Promise.all([docker.systemInfo(), currentUsage()]);
    const closed = await client.mutation(api.computers.heartbeat, {
      token,
      system,
      setup,
      connectorVersion: RUNNER_VERSION,
      usage,
      refusedVersion: refused,
    });
    if (heardFromEva) trust(RUNNER_VERSION);
    if (closed.length > 0) await docker.stopChats(closed);
  } catch (error) {
    console.error(`heartbeat: ${messageOf(error)}`);
  }
}

async function upstreamOnItsNetwork(host: string): Promise<{ host: string; port: number } | null> {
  const target = await readComputerHost(token, host);
  if (!target) return null;
  const { name, port } = target;
  let joined = onNetworkOf.get(name);
  if (!joined) {
    joined = docker.joinNetwork(name);
    onNetworkOf.set(name, joined);
    joined.catch(() => onNetworkOf.delete(name));
  }
  await joined;
  return { host: name, port };
}

async function adoptTunnel(sealed: ArrayBuffer): Promise<void> {
  const { tunnelToken: given } = await openFromComputer(token, sealed, computerTunnelKeySchema);
  if (given === tunnelToken) return;
  if (tunnelToken !== null) {
    console.log("This computer has another tunnel now. Restarting to use it.");
    process.exit(0);
  }
  tunnelToken = given;
  void keepLastingTunnel(given);
  await startProxy(upstreamOnItsNetwork, COMPUTER_PROXY_PORT);
}

async function replyTo(sealed: ArrayBuffer): Promise<ComputerReply> {
  try {
    const request = await openFromComputer(token, sealed, computerRequestSchema);
    if (request.op === "create") await prepared;
    return await perform(request);
  } catch (error) {
    return { kind: "failed", message: messageOf(error).slice(0, 4_000) };
  }
}

async function handle(id: Id<"computerCommands">, sealed: ArrayBuffer): Promise<void> {
  running += 1;
  try {
    if (!(await client.mutation(api.computers.claim, { token, id }))) return;
    const reply = await sealForComputer(token, await replyTo(sealed));
    if (reply.byteLength <= INLINE_REPLY_BYTES) {
      await client.mutation(api.computers.answer, { token, id, reply });
      return;
    }
    const response = await fetch(`${SITE}${ANSWER_PATH}?command=${id}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: reply,
    });
    if (!response.ok) throw new Error(`Eva answered ${response.status}`);
  } catch (error) {
    console.error(`command ${id}: ${messageOf(error)}`);
  } finally {
    running -= 1;
  }
}

async function onInbox(inbox: Inbox): Promise<void> {
  heardFromEva = true;
  if (!inbox) {
    console.log("Eva does not know this computer. Its chats stop, and their files stay.");
    if (computerId) await docker.stopChatsOf(computerId);
    return;
  }
  if (inbox.kind === "removed") {
    console.log("This computer was removed from Eva. Its chats and their files are deleted.");
    await docker.removeEverything(inbox.computerId);
    await endLink(docker.call, self);
    await docker.removeSelf(self);
    return;
  }
  computerId = inbox.computerId;
  refused = isRefused(inbox.version) ? inbox.version : undefined;
  if (inbox.version !== RUNNER_VERSION && !refused && running === 0 && inbox.commands.length === 0) {
    console.log("A new version of the runner exists. Restarting to load it.");
    process.exit(0);
  }
  if (inbox.tunnel) await adoptTunnel(inbox.tunnel).catch((error) => console.error(`tunnel: ${messageOf(error)}`));
  for (const { id, request } of inbox.commands) {
    if (seen.has(id)) continue;
    seen.add(id);
    void handle(id, request);
  }
}

client.onUpdate(api.computers.inbox, { token }, (inbox) => {
  void onInbox(inbox).catch((error) => console.error(messageOf(error)));
});
void beat();
setInterval(() => void beat(), COMPUTER_HEARTBEAT_MS);
keepMeasuringDisk();
