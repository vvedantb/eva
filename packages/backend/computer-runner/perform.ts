import type { ComputerReply, ComputerRequest } from "@eva/shared/computerProtocol";
import * as docker from "./docker";
import { closeTunnels, openTunnel } from "./tunnels";

const APPEND_CHUNK_CHARS = 96_000;

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Does what Eva asked and reports how it went. It never throws. */
export async function perform(request: ComputerRequest): Promise<ComputerReply> {
  try {
    return await run(request);
  } catch (error) {
    if (error instanceof docker.ContainerGoneError) return { kind: "gone" };
    return { kind: "failed", message: messageOf(error).slice(0, 4_000) };
  }
}

async function run(request: ComputerRequest): Promise<ComputerReply> {
  switch (request.op) {
    case "create":
      return { kind: "container", container: await docker.create(request) };
    case "restore":
      return { kind: "container", container: await docker.restore(request) };
    case "save":
      await docker.saveSnapshot(request.name, request.snapshot);
      return { kind: "done" };
    case "forget":
      await docker.forgetSnapshot(request.snapshot);
      return { kind: "done" };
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
      await docker.joinNetwork(request.name);
      return { kind: "tunnel", url: await openTunnel(request.name, request.port) };
    }
  }
}
