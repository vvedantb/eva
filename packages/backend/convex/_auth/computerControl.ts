import {
  wrapDatabaseReader,
  wrapDatabaseWriter,
  type Rules,
} from "convex-helpers/server/rowLevelSecurity";
import type { Auth } from "convex/server";
import type { DataModel, Doc } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { isPersonCalling, isSandboxVmIdentity } from "./sandboxIdentity";

/** In the token of a chat that works on a computer itself: which computer. */
export const EVA_CONTROLS_COMPUTER_CLAIM = "evaControlsComputer";

const rules: Rules<{ controls: string | undefined }, DataModel> = {
  githubRepos: {
    read: async ({ controls }, { computerId }) => computerId === undefined || computerId === controls,
  },
  sessions: {
    read: async ({ controls }, { controlsComputer, computerId }) =>
      controlsComputer !== true || computerId === controls,
  },
  notifications: {
    read: async ({ controls }) => controls !== undefined,
  },
};

async function sandboxCaller(ctx: { auth: Auth }): Promise<{ controls: string | undefined } | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null || !isSandboxVmIdentity(identity)) return null;
  const claim = identity[EVA_CONTROLS_COMPUTER_CLAIM];
  return { controls: typeof claim === "string" ? claim : undefined };
}

/**
 * The database as the caller may see it. A program in a sandbox has the token, and so
 * the rights, of the person who started the chat, also when a teammate or a web page
 * tells it what to do. So for it, a computer and the chats that work on the computer
 * itself do not exist, except from such a chat. Notifications name those chats too, and
 * no program needs them.
 */
export async function readerFor(ctx: { auth: Auth; db: DatabaseReader }): Promise<DatabaseReader> {
  const caller = await sandboxCaller(ctx);
  return caller ? wrapDatabaseReader(caller, ctx.db, rules) : ctx.db;
}

/** See `readerFor`. */
export async function writerFor(ctx: { auth: Auth; db: DatabaseWriter }): Promise<DatabaseWriter> {
  const caller = await sandboxCaller(ctx);
  return caller ? wrapDatabaseWriter(caller, ctx.db, rules) : ctx.db;
}

/** Refuses work that no person sends now, for a chat that works on a computer itself. */
export function refuseControlChat({ controlsComputer }: Pick<Doc<"sessions">, "controlsComputer">): void {
  if (controlsComputer === true) {
    throw new Error("Only the person can write in a chat that works on their computer itself.");
  }
}

/** A chat that works on a computer itself takes its work only from its person, never from another agent. */
export async function assertMayInstruct(
  ctx: { auth: Auth; db: DatabaseReader },
  parent: Doc<"sessionChats"> | Doc<"sessions"> | Doc<"projects">,
): Promise<void> {
  const session = "sessionId" in parent ? await ctx.db.get(parent.sessionId) : parent;
  if (session === null || !("controlsComputer" in session)) return;
  if (!(await isPersonCalling(ctx))) refuseControlChat(session);
}
