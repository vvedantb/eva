export const MAX_SUGGESTION_TEXT_CHARS = 4000;
export const MAX_CANDIDATES = 150;
export const MAX_CANDIDATE_DESCRIPTION_CHARS = 200;
export const MAX_SUGGESTIONS = 5;
export const NONE_OPTION = "none";

export interface SkillCandidate {
  id: string;
  label: string;
  description: string;
}

export interface RankedSuggestion {
  id: string;
  probability: number;
}

export function dedupeCandidates(
  candidates: ReadonlyArray<SkillCandidate>,
): SkillCandidate[] {
  const seen = new Set<string>();
  const out: SkillCandidate[] = [];
  for (const candidate of candidates) {
    if (out.length >= MAX_CANDIDATES) break;
    const label = candidate.label.trim();
    if (label.length === 0) continue;
    if (label.toLowerCase() === NONE_OPTION) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: candidate.id, label, description: candidate.description });
  }
  return out;
}

export function rankSuggestions(
  probabilities: Record<string, number>,
  candidates: ReadonlyArray<{ id: string; label: string }>,
): RankedSuggestion[] {
  const idByLabel = new Map<string, string>();
  for (const candidate of candidates) {
    idByLabel.set(candidate.label.trim().toLowerCase(), candidate.id);
  }
  const ranked: RankedSuggestion[] = [];
  for (const [label, probability] of Object.entries(probabilities)) {
    const key = label.trim().toLowerCase();
    if (key === NONE_OPTION) continue;
    const id = idByLabel.get(key);
    if (id === undefined) continue;
    ranked.push({ id, probability });
  }
  ranked.sort((a, b) => b.probability - a.probability);
  return ranked.slice(0, MAX_SUGGESTIONS);
}
