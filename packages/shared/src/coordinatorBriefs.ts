/** Coordinator briefs that waited behind a running turn, as one message in the order sent. */
export function joinCoordinatorBriefs(briefs: readonly string[]): string {
  return [
    `${briefs.length} briefs arrived while you worked. Do them together in this turn, in one PR unless a brief asks for its own. Where two briefs conflict, the later one wins.`,
    ...briefs.map((brief, index) => `Brief ${index + 1} of ${briefs.length}:\n${brief}`),
  ].join("\n\n");
}
