type Teammate<Id extends string> = {
  _id: Id;
  fullName?: string;
  email?: string;
};

export type TeammateMatch<Id extends string> =
  | { ok: true; userIds: Id[] }
  | { ok: false; error: string };

const words = (text: string) => text.trim().toLowerCase().split(/\s+/);

function label(teammate: Teammate<string>): string {
  return `${teammate.fullName?.trim() || "No name"} (${teammate.email ?? teammate._id})`;
}

function candidates<Id extends string>(
  teammates: readonly Teammate<Id>[],
  person: string,
): Teammate<Id>[] {
  const wanted = person.trim().replace(/^@/, "").toLowerCase();
  if (!wanted) return [];
  const exact = teammates.filter(
    (t) =>
      t._id === person.trim() ||
      t.email?.toLowerCase() === wanted ||
      t.fullName?.trim().toLowerCase() === wanted,
  );
  if (exact.length > 0) return exact;
  const wantedWords = words(wanted);
  return teammates.filter((t) => {
    const nameWords = words(t.fullName ?? "");
    return wantedWords.every((w, i) =>
      i === 0 ? nameWords[0].startsWith(w) : nameWords.slice(1).some((n) => n.startsWith(w)),
    );
  });
}

/**
 * Resolves each name, email or user id to exactly one teammate. One that
 * matches nobody or several fails the whole list, so a caller never notifies
 * the wrong person or only half of the people it named.
 */
export function matchTeammates<Id extends string>(
  teammates: readonly Teammate<Id>[],
  people: readonly string[],
): TeammateMatch<Id> {
  const userIds = new Set<Id>();
  const problems: string[] = [];
  for (const person of people) {
    const found = candidates(teammates, person);
    if (found.length === 1) userIds.add(found[0]._id);
    else if (found.length === 0) problems.push(`Nobody matches "${person}".`);
    else problems.push(`"${person}" matches ${found.map(label).join(", ")}.`);
  }
  if (problems.length === 0) return { ok: true, userIds: [...userIds] };
  const team =
    teammates.length === 0
      ? "This chat's repo has no teammates to notify."
      : `Teammates on this chat's repo: ${teammates.map(label).join(", ")}.`;
  return {
    ok: false,
    error: `Nobody was notified. ${problems.join(" ")} ${team}`,
  };
}
