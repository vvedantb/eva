import type { GenericDatabaseWriter } from "convex/server";
import type { DataModel } from "../_generated/dataModel";

type DatabaseWriter = GenericDatabaseWriter<DataModel>;

const STARTUP_ACTIVITY = JSON.stringify([
  { type: "tool", label: "Starting sandbox...", status: "active" },
]);

export async function seedSandboxStartupActivity(
  db: DatabaseWriter,
  entityId: string,
): Promise<void> {
  const existing = await db
    .query("streamingActivity")
    .withIndex("by_entity", (q) => q.eq("entityId", entityId))
    .first();
  if (existing) {
    await db.patch(existing._id, {
      currentActivity: STARTUP_ACTIVITY,
      currentContent: "",
      lastUpdatedAt: Date.now(),
    });
  } else {
    await db.insert("streamingActivity", {
      entityId,
      currentActivity: STARTUP_ACTIVITY,
      currentContent: "",
      lastUpdatedAt: Date.now(),
    });
  }
}

export async function clearSandboxStartupActivity(
  db: DatabaseWriter,
  entityId: string,
): Promise<void> {
  const existing = await db
    .query("streamingActivity")
    .withIndex("by_entity", (q) => q.eq("entityId", entityId))
    .first();
  if (existing) await db.delete(existing._id);
}
