import type { DatabaseReader } from "../_generated/server";
import { findMainChat } from "../_sessionChats/helpers";
import {
  findCoordinatorSession,
  type OwnerChat,
  type OwnerEntity,
} from "./owner";

/** The session and main chat of a piece of work or of a project's coordinator, if they exist. */
export async function findWorkChat(
  db: DatabaseReader,
  entity: OwnerEntity,
): Promise<OwnerChat | null> {
  const session =
    entity.kind === "work"
      ? entity.session
      : await findCoordinatorSession(db, entity.project._id);
  if (!session) return null;
  const chat = await findMainChat(db, session._id);
  return chat ? { session, chat } : null;
}
