import { api, type Doc, type Id } from "@eva/backend";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNow } from "./clock";
import { COMPUTER_CLOCK_MS, controlBlockedReason } from "./computers";

/**
 * A computer as an entry of the app selector: an agent works on the computer itself, not
 * on an app. `blocked` says why no chat can start there now.
 */
export interface ComputerApp {
  repoId: Id<"githubRepos">;
  name: string;
  blocked: string | null;
}

/** The person's own computers for the app selector. Empty for a person without one. */
export function useComputerApps(): ComputerApp[] {
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  return (computers ?? []).flatMap((computer) =>
    computer.repoId === undefined
      ? []
      : [{ repoId: computer.repoId, name: computer.name, blocked: controlBlockedReason(computer, now) }],
  );
}

/** The computer that a new chat in this entry controls. Undefined for an app, and while it loads. */
export function useControlledComputer(
  repo: Pick<Doc<"githubRepos">, "_id" | "name" | "label" | "computerId">,
): ComputerApp | undefined {
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  if (repo.computerId === undefined || computers === undefined) return undefined;
  const computer = computers.find(({ _id }) => _id === repo.computerId);
  return computer
    ? { repoId: repo._id, name: computer.name, blocked: controlBlockedReason(computer, now) }
    : { repoId: repo._id, name: repo.label ?? repo.name, blocked: "Removed from Eva" };
}
