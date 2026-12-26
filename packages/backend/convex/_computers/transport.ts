"use node";

import type { GenericActionCtx } from "convex/server";
import {
  COMPUTER_OFFLINE_MS,
  computerReplySchema,
  openFromComputer,
  sealForComputer,
  type ComputerReply,
  type ComputerRequest,
} from "@eva/shared/computerProtocol";
import { internal } from "../_generated/api";
import type { DataModel, Id } from "../_generated/dataModel";
import { decryptValue } from "../encryption";
import {
  SandboxProviderError,
  type ComputerTransport,
} from "../_sandbox/provider";
import { sleep } from "../_shared/async";

const PICK_UP_MS = 20_000;
const FIRST_POLL_MS = 60;
const MAX_POLL_MS = 1_000;

/** The computer cannot be reached now. Its containers and files still exist. */
export class ComputerOfflineError extends SandboxProviderError {
  constructor(name: string) {
    const detail = `${name} is offline. This chat continues when the computer is on and Docker runs.`;
    super(detail, { detail });
    this.name = "ComputerOfflineError";
  }
}

/** Sends one encrypted command to a linked computer and waits for its answer. */
export class ConvexComputerTransport implements ComputerTransport {
  constructor(private readonly ctx: GenericActionCtx<DataModel>) {}

  async send(
    computerId: string,
    request: ComputerRequest,
    timeoutMs: number,
  ): Promise<ComputerReply> {
    const computer = await this.ctx.runQuery(
      internal.computers.getForTransport,
      { id: computerId },
    );
    if (!computer) {
      throw new Error("This chat's computer was removed from Eva.");
    }
    if (Date.now() - (computer.lastSeenAt ?? 0) > COMPUTER_OFFLINE_MS) {
      throw new ComputerOfflineError(computer.name);
    }
    if (request.op === "create" && computer.setup?.kind === "failed") {
      throw new Error(
        `${computer.name} could not finish its set-up: ${computer.setup.error}`,
      );
    }
    if (request.op === "create" && computer.setup?.kind !== "ready") {
      const detail = `${computer.name} is still getting ready. This chat starts when it is done.`;
      throw new SandboxProviderError(detail, { detail });
    }
    const token = await decryptValue(computer.sealedToken);
    const id = await this.ctx.runMutation(internal.computers.enqueue, {
      computerId: computer.computerId,
      request: await sealForComputer(token, request),
    });
    try {
      const sealed = await this.waitForAnswer(id, computer.name, timeoutMs);
      const reply = await openFromComputer(token, sealed, computerReplySchema);
      if (reply.kind === "failed") {
        throw new SandboxProviderError(
          `${computer.name}: ${request.op} failed: ${reply.message}`,
          { detail: reply.message },
        );
      }
      return reply;
    } finally {
      await this.ctx.runMutation(internal.computers.discard, { id });
    }
  }

  private async waitForAnswer(
    id: Id<"computerCommands">,
    name: string,
    timeoutMs: number,
  ): Promise<ArrayBuffer> {
    const sentAt = Date.now();
    let pollMs = FIRST_POLL_MS;
    for (;;) {
      await sleep(pollMs);
      pollMs = Math.min(pollMs * 1.3, MAX_POLL_MS);
      const state = await this.ctx.runQuery(internal.computers.commandState, {
        id,
      });
      if (!state) throw new ComputerOfflineError(name);
      if (state.kind === "answered") return state.reply;
      if (state.kind === "answeredInFile") {
        const file = await this.ctx.storage.get(state.file);
        if (!file) throw new Error(`${name}: the answer was lost`);
        return await file.arrayBuffer();
      }
      const waited = Date.now() - sentAt;
      if (state.kind === "waiting" && waited > PICK_UP_MS) {
        throw new ComputerOfflineError(name);
      }
      if (waited > timeoutMs) {
        const detail = `${name}: no answer after ${Math.round(timeoutMs / 1000)} s`;
        throw new SandboxProviderError(detail, { detail });
      }
    }
  }
}
