import type { api, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { createContext, type ReactNode } from "react";

export type UserProfile = NonNullable<FunctionReturnType<typeof api.users.get>>;

/** A host app's extra row on the user hover card. Null (the preview comments overlay) shows none. */
export const UserCardFooterContext = createContext<
  ((userId: Id<"users">, user: UserProfile) => ReactNode) | null
>(null);
