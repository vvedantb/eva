import { api, type Id } from "@eva/backend";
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
