import { hostname } from "node:os";
import { ConvexClient } from "convex/browser";
import {
  COMPUTER_HEARTBEAT_MS,
  computerRequestSchema,
  openFromComputer,
  sealForComputer,
  type ComputerReply,
  type ComputerRequest,
} from "@eva/shared/computerProtocol";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import * as docker from "./docker";
import { closeTunnels, openTunnel } from "./tunnels";

declare const RUNNER_VERSION: string;

const INLINE_REPLY_BYTES = 900_000;
const APPEND_CHUNK_CHARS = 96_000;

type Inbox = FunctionReturnType<typeof api.computers.inbox>;
type Setup =
  | { kind: "preparing" }
  | { kind: "ready" }
  | { kind: "failed"; error: string };

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const token = required("EVA_TOKEN");
const self = hostname();
const client = new ConvexClient(required("EVA_URL"));
const seen = new Set<Id<"computerCommands">>();
let running = 0;
let setup: Setup = { kind: "preparing" };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function prepare(): Promise<void> {
  try {
    await docker.joinNetwork(self);
    console.log("Preparing the sandbox image. The first time takes some minutes.");
    await docker.ensureImage();
    setup = { kind: "ready" };
    console.log("Ready.");
  } catch (error) {
    setup = { kind: "failed", error: messageOf(error).slice(0, 500) };
    console.error(setup.error);
  }
  await beat();
}

const prepared = prepare();

async function beat(): Promise<void> {
  try {
    await client.mutation(api.computers.heartbeat, {
      token,
      system: await docker.systemInfo(),
      setup,
    });
  } catch (error) {
    console.error(`heartbeat: ${messageOf(error)}`);
  }
}

async function perform(request: ComputerRequest): Promise<ComputerReply> {
  switch (request.op) {
    case "create":
      await prepared;
      if (setup.kind === "failed") throw new Error(setup.error);
      return { kind: "container", container: await docker.create(request) };
    case "inspect":
      return { kind: "container", container: await docker.inspect(request.name) };
    case "start":
      await docker.start(request.name);
      return { kind: "container", container: await docker.inspect(request.name) };
    case "stop":
      closeTunnels(request.name);
      await docker.stop(request.name);
      return { kind: "container", container: await docker.inspect(request.name) };
    case "remove":
      closeTunnels(request.name);
      await docker.remove(request.name);
      return { kind: "done" };
    case "exec":
      return {
        kind: "exec",
        ...(await docker.exec(request.name, request.script, request)),
      };
    case "append": {
      const path = `'${request.path.replace(/'/g, "'\\''")}'`;
      for (
        let at = 0;
        at === 0 || at < request.base64.length;
        at += APPEND_CHUNK_CHARS
      ) {
        const chunk = request.base64.slice(at, at + APPEND_CHUNK_CHARS);
        const result = await docker.exec(
          request.name,
          `umask 077; printf %s '${chunk}' | base64 -d >> ${path}`,
          { timeoutSeconds: 60, detached: false },
        );
        if (result.exitCode !== 0) throw new Error(result.output);
      }
      return { kind: "done" };
    }
    case "tunnel": {
      const { running: up } = await docker.inspect(request.name);
      if (!up) throw new Error("the sandbox is stopped");
      return { kind: "tunnel", url: await openTunnel(request.name, request.port) };
    }
  }
}

async function replyTo(sealed: ArrayBuffer): Promise<ComputerReply> {
  try {
    return await perform(
      await openFromComputer(token, sealed, computerRequestSchema),
    );
  } catch (error) {
    if (error instanceof docker.ContainerGoneError) return { kind: "gone" };
    return { kind: "failed", message: messageOf(error).slice(0, 4_000) };
  }
}

async function handle(id: Id<"computerCommands">, sealed: ArrayBuffer): Promise<void> {
  running += 1;
  try {
    if (!(await client.mutation(api.computers.claim, { token, id }))) return;
    const reply = await sealForComputer(token, await replyTo(sealed));
    if (reply.byteLength <= INLINE_REPLY_BYTES) {
      await client.mutation(api.computers.answer, {
        token,
        id,
        reply: { kind: "answered", reply },
      });
      return;
    }
    const url = await client.mutation(api.computers.uploadUrl, { token });
    const response = await fetch(url, { method: "POST", body: reply });
    const { storageId } = await response.json();
    await client.mutation(api.computers.answer, {
      token,
      id,
      reply: { kind: "answeredInFile", file: storageId },
    });
  } catch (error) {
    console.error(`command ${id}: ${messageOf(error)}`);
  } finally {
    running -= 1;
  }
}

async function onInbox(inbox: Inbox): Promise<void> {
  if (!inbox) {
    console.log("This computer was removed from Eva. The runner stops.");
    await docker.removeSelf(self);
    return;
  }
  if (inbox.version !== RUNNER_VERSION && running === 0 && inbox.commands.length === 0) {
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
