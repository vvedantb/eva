import { expect, test } from "bun:test";
import fc from "fast-check";
import { PR_RECAP_WALKTHROUGH_MARKER, parsePrRecapOutput } from "../../convex/_prRecapWorkflow/prompts";

const recapLikeArb = fc
  .tuple(
    fc.constantFrom("# ", "## ", "### ", ""),
    fc.string({ minLength: 1, maxLength: 30 }),
    fc.string({ maxLength: 200 }),
  )
  .map(([heading, title, body]) => `${heading}${title}\n\n${body}`);

test("49867f014: agent output without the walkthrough marker is never accepted as a finished recap", () => {
  fc.assert(
    fc.property(
      fc.oneof(recapLikeArb, fc.string({ maxLength: 300 })),
      fc.array(fc.stringMatching(/^[a-z/]{1,12}\.ts$/), { maxLength: 4 }),
      (raw, changedFiles) => {
        fc.pre(!raw.includes(PR_RECAP_WALKTHROUGH_MARKER));
        expect(parsePrRecapOutput(raw, changedFiles).ok).toBe(false);
      },
    ),
  );
});
