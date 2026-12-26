import type { Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { convexEnvironmentValidator } from "../_validators/tableFields";
import { ConvexApiError } from "./convexApi";
import { accessTokenOrNull, type ConnectorCtx } from "./resolve";

export type ConvexEnvironment = Infer<typeof convexEnvironmentValidator>;

/**
 * Runs a Convex API call with the team's sign-in; null when the team has none.
 * A refused token marks the connection "Reconnect".
 */
export async function withConvexToken<T>(
  ctx: ConnectorCtx,
  teamId: Id<"teams">,
  call: (token: string) => Promise<T>,
): Promise<T | null> {
  const token = await accessTokenOrNull(ctx, teamId, "convex", null);
  if (token === null) return null;
  try {
    return await call(token);
  } catch (error) {
    if (error instanceof ConvexApiError && error.status === 401) {
      await accessTokenOrNull(ctx, teamId, "convex", token);
    }
    throw error;
  }
}
