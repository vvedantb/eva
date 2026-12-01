/**
 * The Linear issue identifiers in pasted text (web and phone "Import from
 * Linear"): one per line, an issue URL (`linear.app/<team>/issue/TEAM-123`)
 * or a bare identifier, upper-cased, each once, in order.
 */
export function parseLinearIdentifiers(text: string): string[] {
  const identifiers = new Set<string>();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const urlMatch = trimmed.match(/linear\.app\/[^/]+\/issue\/([A-Z]+-\d+)/i);
    if (urlMatch?.[1]) {
      identifiers.add(urlMatch[1].toUpperCase());
      continue;
    }
    const idMatch = trimmed.match(/^([A-Z]+-\d+)$/i);
    if (idMatch?.[1]) identifiers.add(idMatch[1].toUpperCase());
  }
  return Array.from(identifiers);
}

/** The import's success toast: "Imported 1 task", "Imported 3 tasks". */
export function linearImportedMessage(count: number): string {
  return `Imported ${count} task${count === 1 ? "" : "s"}`;
}

/** The import button: "Import 1 Issue", "Import 3 Issues". */
export function linearImportLabel(count: number): string {
  return `Import ${count} Issue${count === 1 ? "" : "s"}`;
}

/** The task a fetched Linear issue becomes. */
export function linearIssueTask(issue: { identifier: string; title: string; description?: string | null }) {
  return { title: `${issue.identifier}: ${issue.title}`, description: issue.description || undefined };
}
