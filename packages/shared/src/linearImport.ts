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

export function linearImportedMessage(count: number): string {
  return `Imported ${count} task${count === 1 ? "" : "s"}`;
}

export function linearImportLabel(count: number): string {
  return `Import ${count} Issue${count === 1 ? "" : "s"}`;
}

export function linearIssueTask(issue: { identifier: string; title: string; description?: string | null }) {
  return { title: `${issue.identifier}: ${issue.title}`, description: issue.description || undefined };
}
