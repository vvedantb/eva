import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { firstNameByUserId } from "@eva/shared";

/** The people the Board's cards name, and who looks at it. */
export function useBoardPeople() {
  const users = useQuery(api.users.listAll);
  const viewerId = useQuery(api.auth.me) ?? undefined;
  const names = new Map<string, string>(firstNameByUserId(users ?? []));
  return { users, viewerId, nameOf: (userId: string) => names.get(userId) };
}
