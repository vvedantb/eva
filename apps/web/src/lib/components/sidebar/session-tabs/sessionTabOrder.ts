export function mergeSessionTabOrder<T extends { _id: string }>(
  sessions: T[],
  order: readonly string[],
): T[] {
  if (order.length === 0) return sessions;
  const byId = new Map(sessions.map((session) => [session._id, session]));
  const ordered: T[] = [];
  const placed = new Set<string>();
  for (const id of order) {
    const session = byId.get(id);
    if (session === undefined || placed.has(id)) continue;
    ordered.push(session);
    placed.add(id);
  }
  for (const session of sessions) {
    if (placed.has(session._id)) continue;
    ordered.push(session);
  }
  return ordered;
}
