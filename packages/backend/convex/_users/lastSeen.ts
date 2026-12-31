import type {
  GenericDatabaseReader,
  GenericDatabaseWriter,
} from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";

export const LAST_SEEN_MIN_INTERVAL_MS = 2 * 60 * 1000;

type LastSeenFields = {
  lastSeenAt?: number;
  lastSeenPath?: string;
};

export async function getUserPresenceRow(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
) {
  return db
    .query("userPresence")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
}

export function mergeLastSeen(
  row: LastSeenFields | null,
  user: LastSeenFields | null,
): LastSeenFields {
  return {
    lastSeenAt: row?.lastSeenAt ?? user?.lastSeenAt,
    lastSeenPath: row?.lastSeenPath ?? user?.lastSeenPath,
  };
}

export function shouldWriteLastSeenAt(
  existing: number | undefined,
  now: number,
): boolean {
  return (
    existing === undefined || now - existing > LAST_SEEN_MIN_INTERVAL_MS
  );
}

export async function loadLastSeenAt(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
): Promise<number | undefined> {
  const row = await getUserPresenceRow(db, userId);
  if (row?.lastSeenAt !== undefined) return row.lastSeenAt;
  const user = await db.get(userId);
  return user?.lastSeenAt;
}

/** Return the delay until another visit can refresh the timestamp, even after rapid navigation. */
export async function recordVisit(
  db: GenericDatabaseWriter<DataModel>,
  userId: Id<"users">,
  path?: string,
): Promise<number> {
  const row = await getUserPresenceRow(db, userId);
  const now = Date.now();
  const patch: LastSeenFields = {};
  if (shouldWriteLastSeenAt(row?.lastSeenAt, now)) patch.lastSeenAt = now;
  if (path !== undefined && path !== row?.lastSeenPath) patch.lastSeenPath = path;
  if (!row) await db.insert("userPresence", { userId, ...patch });
  else if (patch.lastSeenAt !== undefined || patch.lastSeenPath !== undefined) {
    await db.patch(row._id, patch);
  }
  const lastSeenAt = patch.lastSeenAt ?? row?.lastSeenAt ?? now;
  return LAST_SEEN_MIN_INTERVAL_MS + 1 - (now - lastSeenAt);
}
