export const READ_ONLY_DELIVERABLE_MARKER = "<!-- DELIVERABLE -->";

export function extractReadOnlyDeliverable(resultText: string): string {
  const trimmed = resultText.trim();
  if (!trimmed) return trimmed;

  const markerIdx = trimmed.indexOf(READ_ONLY_DELIVERABLE_MARKER);
  if (markerIdx === -1) return trimmed;

  const afterMarker = trimmed
    .slice(markerIdx + READ_ONLY_DELIVERABLE_MARKER.length)
    .trimStart();

  return stripLeadingHorizontalRule(afterMarker).trim();
}

function stripLeadingHorizontalRule(text: string): string {
  if (!text.startsWith("---")) return text;
  const afterHr = text.slice(3);
  if (!afterHr.startsWith("\n") && afterHr.length > 0) return text;
  return afterHr.trimStart();
}
