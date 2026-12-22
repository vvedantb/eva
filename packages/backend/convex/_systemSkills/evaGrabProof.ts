export function buildEvaGrabProofContent(): string {
  return `# eva-grab-proof

Grab a screenshot of the current work as proof.

1. Load the \`eva-capture\` skill (eva MCP \`get_skill\`) and follow it.
2. If the screen needs data to show the change, seed mock data first.
3. Delete any mock data you seeded after the capture.
`;
}
