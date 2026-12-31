import { z } from "zod";

export const verdictSchema = z.object({
  requirements: z.array(
    z.object({
      requirement: z.string(),
      status: z.enum(["met", "missed", "cannot_tell"]),
      evidence: z.string(),
    }),
  ),
  findings: z.array(
    z.object({
      title: z.string(),
      severity: z.enum(["high", "medium", "low"]),
      file: z.string(),
      line: z.number().nullable(),
      failure: z.string(),
      evidence: z.string(),
      confidence: z.number().min(0).max(1).optional(),
    }),
  ),
  verdict: z.enum(["pass", "needs_changes"]),
});
export type Verdict = z.infer<typeof verdictSchema>;

const VERDICT_EXAMPLE = `{
  "requirements": [{ "requirement": "", "status": "met | missed | cannot_tell", "evidence": "path:line and why" }],
  "findings": [{ "title": "", "severity": "high | medium | low", "file": "", "line": 0, "failure": "the exact input or state, and the wrong result", "evidence": "the code path that proves it", "confidence": 0.0 }],
  "verdict": "pass | needs_changes"
}`;

/** The verifier sees the request and the diff only: no worker report, PR text or changelog. */
export function buildVerifierPrompt(requests: readonly string[], diff: string): string {
  return `You verify a code change that someone else wrote. You did not write it and you have no notes from its author. The current folder is the repository with the change applied. You can read and search files, but you cannot run anything.

Decide whether the change does what was asked, and find real faults in it.

Rules:
- Read the surrounding code before you report a fault. Follow the callers and the data to the end.
- Report a fault only when you can name the exact state or input that triggers it and the wrong result. Leave out style, naming, missing tests, possible improvements and guesses.
- Report only faults this change adds, or requirements it misses. Leave out faults that were there before.
- Steps about pushing, merging, CI, screenshots, reports, changelogs and paid checks are outside this check.
- Later requests replace earlier ones when they conflict. Some requests give context for work done in another change: say cannot_tell for those.
- An empty findings list is a good answer when the change is sound.

<requests>
${requests.map((request, index) => `<request n="${index + 1}">\n${request}\n</request>`).join("\n")}
</requests>

<diff>
${diff}
</diff>

End with one JSON object in a \`\`\`json block and nothing after it:
${VERDICT_EXAMPLE}`;
}

export function parseVerdict(text: string): Verdict {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)];
  const last = blocks[blocks.length - 1]?.[1];
  if (last === undefined) throw new Error("the verifier gave no JSON block");
  return verdictSchema.parse(JSON.parse(last));
}
