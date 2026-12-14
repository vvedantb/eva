import { expect, test } from "bun:test";
import fc from "fast-check";
import path from "node:path";
import { isSafeClaudeSessionId } from "../../callback-src/utils";

const TRANSCRIPT_DIR = "/home/eva/.claude/projects/-tmp-repo";

const sessionIdArb = fc.oneof(
  fc.uuid(),
  fc.string(),
  fc.array(fc.constantFrom(".", "..", "/", "\\", "a", "1", "-", "_", "%2e", "\u0000"), { maxLength: 6 }).map((parts) => parts.join("")),
);

test("dcd8aa3a3: an accepted Claude session id stays one file inside the transcript dir", () => {
  fc.assert(
    fc.property(sessionIdArb, (sessionId) => {
      if (!isSafeClaudeSessionId(sessionId)) return;
      const transcript = path.posix.join(TRANSCRIPT_DIR, `${sessionId}.jsonl`);
      expect(path.posix.dirname(transcript)).toBe(TRANSCRIPT_DIR);
      expect(path.posix.join(TRANSCRIPT_DIR, sessionId).startsWith(`${TRANSCRIPT_DIR}/`)).toBe(true);
      expect(path.posix.dirname(path.posix.join(TRANSCRIPT_DIR, sessionId))).toBe(TRANSCRIPT_DIR);
    }),
    { numRuns: 1000 },
  );
});
