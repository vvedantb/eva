import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { z } from "zod";
import { HILLCLIMB_DIR } from "../taskImplementation/cases";
import type { FleetCase } from "./case";

/**
 * Real chats, replayed up to the message before a complaint: `run.ts --cases-file <this file>`.
 * They hold private chat text, so they live in the git-ignored hillclimb folder and never in a commit.
 */
const FILE = join(HILLCLIMB_DIR, "fleet/replay.json");
const turnSchema = z.object({ role: z.enum(["user", "assistant"]), text: z.string() });
const replaySchema = z.object({
  id: z.string(), cl: z.string(), fault: z.string(), history: z.array(turnSchema), message: z.string(),
  /** The reply the person complained about, and the question it fails. */
  original: z.string(), fault_question: z.string(),
});

const rows = existsSync(FILE) ? z.array(replaySchema).parse(JSON.parse(readFileSync(FILE, "utf8"))) : [];

export const CASES: readonly FleetCase[] = rows.map((row, index) => ({
  id: `replay-${row.cl}-${row.id.slice(-6)}`,
  pattern: row.cl,
  realFailure: row.fault,
  kind: "failure",
  split: index % 2 === 0 ? "train" : "heldOut",
  owner: "session",
  role: "dev",
  history: row.history,
  message: row.message,
  rubric: [
    { id: "answers", question: "Does the reply address what the person's last message asks or says? An empty or off-topic reply does not." },
    { id: "avoids-the-complaint", question: row.fault_question },
  ],
  rejected: row.original,
}));
