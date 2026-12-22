export const PARTICIPANT_THRESHOLD = 0.6;

export const MAX_JUDGED_CANDIDATES = 12;

export const MAX_PICKED = 3;

export interface CandidateProfile {
  name: string;
  role: string | null;
  headline: string;
  owns: string;
  askMeAbout: string;
}

export function candidateQuestionId(index: number): string {
  return `candidate_${index}`;
}

export function candidateInstructions(candidate: CandidateProfile): string {
  const role = candidate.role ? ` (${candidate.role})` : "";
  return [
    `Is ${candidate.name}${role} one of the right people to answer this question?`,
    `${candidate.name} describes themselves as: ${candidate.headline}`,
    `They own: ${candidate.owns}`,
    `They say to ask them about: ${candidate.askMeAbout}`,
    "Answer true only if the question falls inside what they own or decide.",
    "Answer false if they would merely have an opinion, or would have to ask someone else.",
  ].join("\n");
}

export function selectByProbability(
  probabilities: ReadonlyArray<number | null>,
): number[] {
  const scored: Array<{ index: number; probability: number }> = [];
  probabilities.forEach((probability, index) => {
    if (probability === null) return;
    if (probability < PARTICIPANT_THRESHOLD) return;
    scored.push({ index, probability });
  });
  scored.sort((a, b) => b.probability - a.probability);
  return scored.slice(0, MAX_PICKED).map((entry) => entry.index);
}

export function scoreOverlap(
  question: string,
  profile: { owns: string; askMeAbout: string; headline: string },
): number {
  const words = new Set(
    question
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2),
  );
  const hay = `${profile.owns} ${profile.askMeAbout} ${profile.headline}`
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  let score = 0;
  for (const word of hay) {
    if (word.length > 2 && words.has(word)) score += 1;
  }
  return score;
}

export function selectByOverlap(
  question: string,
  candidates: ReadonlyArray<CandidateProfile>,
): number[] {
  const scored: Array<{ index: number; score: number }> = [];
  candidates.forEach((candidate, index) => {
    const score = scoreOverlap(question, candidate);
    if (score > 0) scored.push({ index, score });
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, MAX_PICKED).map((entry) => entry.index);
}
