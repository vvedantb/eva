import { hostname } from "node:os";
import { ConvexClient } from "convex/browser";
import {
  COMPUTER_HEARTBEAT_MS,
  computerRequestSchema,
  openFromComputer,
  sealForComputer,
  type ComputerReply,
} from "@eva/shared/computerProtocol";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { ANSWER_PATH } from "../convex/_computers/runnerPath";
import * as docker from "./docker";
import { hasLargeFreeFile, shrinkFile } from "./diskFile";
import { call } from "./dockerApi";
import { SITE, endLink, required, takeLinkName } from "./link";
import { messageOf, perform } from "./perform";
import { currentUsage, keepMeasuringDisk, measureDisk } from "./usage";
import { isRefused, trust } from "./versions";

declare const RUNNER_VERSION: string;

const INLINE_REPLY_BYTES = 900_000;
const FIRST_RETRY_MS = 60_000;
const MAX_RETRY_MS = 30 * 60_000;
const IDLE_WORK_MS = 10 * 60_000;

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
let cleanedUp: Promise<void> | undefined;
let setup: Setup = { kind: "preparing" };
let retryMs = FIRST_RETRY_MS;
let heardFromEva = false;
let leavesCommandsInEva = false;
let refused: string | undefined;

async function prepare(): Promise<void> {
  try {
    await takeLinkName(call, self);
    console.log("Preparing the sandbox image. The first time takes some minutes.");
    await docker.ensureImage();
    await docker.prepareWalls();
    setup = { kind: "ready" };
    console.log("Ready.");
    void measureDisk(beat);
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

async function replyTo(sealed: ArrayBuffer): Promise<ComputerReply> {
  try {
    const request = await openFromComputer(token, sealed, computerRequestSchema);
    if (request.op === "create" || request.op === "restore") await prepared;
    const reply = await perform(request);
    if (request.op === "remove" || request.op === "forget") void measureDisk(beat);
    return reply;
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

async function cleanUp(id: string): Promise<void> {
  for (const step of [docker.removeChatsInFolders, docker.cleanUpCopies]) {
    await step(id).catch((error) => console.error(`clean-up: ${messageOf(error)}`));
  }
}

async function workWhenIdle(): Promise<void> {
  if (setup.kind !== "ready" || !(docker.needsRestart() || (await hasLargeFreeFile()))) return;
  if (!(await docker.isIdle()) || running > 0) return;
  leavesCommandsInEva = true;
  if (docker.needsRestart()) {
    await docker.restartLinux();
    process.exit(0);
  }
  console.log("Much of the disk file is free. Linux stops for some minutes to make it smaller.");
  await shrinkFile();
}

async function onInbox(inbox: Inbox): Promise<void> {
  if (leavesCommandsInEva) return;
  heardFromEva = true;
  if (!inbox) {
    console.log("Eva does not know this computer. Its chats stop, and their files stay.");
    if (computerId) await docker.stopChatsOf(computerId);
    return;
  }
  if (inbox.kind === "removed") {
    console.log("This computer was removed from Eva. Its chats and their files are deleted.");
    await docker.removeEverything(inbox.computerId);
    await endLink(call, self);
    await docker.removeSelf(self);
    return;
  }
  cleanedUp ??= cleanUp(inbox.computerId);
  await cleanedUp;
  computerId = inbox.computerId;
  refused = isRefused(inbox.version) ? inbox.version : undefined;
  if (inbox.version !== RUNNER_VERSION && !refused && running === 0 && inbox.commands.length === 0) {
    console.log("A new version of the runner exists. Restarting to load it.");
    process.exit(0);
  }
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
keepMeasuringDisk(beat);
setInterval(() => {
  workWhenIdle().catch((error) => console.error(`idle work: ${messageOf(error)}`));
}, IDLE_WORK_MS);
