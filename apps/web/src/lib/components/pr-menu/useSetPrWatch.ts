import { api, type Id } from "@eva/backend";
import { prWatchErrorMessage } from "@eva/shared";
import { toast } from "@vvedantb/ui";
import { useMutation } from "convex/react";

/** Turns the agent's watch on a PR on or off, with a toast when it fails. */
export function useSetPrWatch() {
  const setWatch = useMutation(api.pullRequests.setWatch);
  return (pullRequestId: Id<"pullRequests">, watching: boolean) => {
    setWatch({ pullRequestId, watching }).catch(() => {
      toast.error(prWatchErrorMessage(watching));
    });
  };
}
