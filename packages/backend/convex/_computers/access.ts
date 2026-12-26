import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";

/** Loads a computer for its owner. For anyone else it does not exist. */
export async function getOwnComputer(
  db: GenericDatabaseReader<DataModel>,
  computerId: Id<"computers">,
  userId: Id<"users">,
): Promise<Doc<"computers">> {
  const computer = await db.get(computerId);
  if (computer?.userId !== userId) throw new Error("Computer not found");
  return computer;
}
