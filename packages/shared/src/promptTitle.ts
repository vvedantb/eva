import { tokenizedToDisplayText } from "./mentionText";

const PROMPT_TITLE_MAX = 60;

function plainMarkdownLine(line: string): string {
  return line
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function titleFromPrompt(prompt: string): string {
  const line =
    tokenizedToDisplayText(prompt)
      .split("\n")
      .map(plainMarkdownLine)
      .find((candidate) => candidate.length > 0) ?? "";
  if (line.length <= PROMPT_TITLE_MAX) return line;
  const cut = line.slice(0, PROMPT_TITLE_MAX + 1);
  const space = cut.lastIndexOf(" ");
  const end = space > PROMPT_TITLE_MAX / 2 ? space : PROMPT_TITLE_MAX;
  return `${cut.slice(0, end).replace(/[\s.,;:!?-]+$/, "")}…`;
}
