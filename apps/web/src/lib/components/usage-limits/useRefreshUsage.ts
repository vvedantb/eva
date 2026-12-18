import { useState } from "react";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import { toast } from "@vvedantb/ui";
import {
  USAGE_REFRESH_FAILED,
  usageRefreshFailure,
  type UsageRefreshOutcome,
} from "@eva/shared/usageLimits";

export function useRefreshUsage() {
  const refreshAll = useAction(api.usageLimitsActions.refreshAll);
  const [pending, setPending] = useState(false);

  const refresh = async () => {
    if (pending) return;
    setPending(true);
    let results: readonly UsageRefreshOutcome[] = [];
    try {
      const response = await refreshAll({});
      results = response.results;
    } catch {
      toast.error(USAGE_REFRESH_FAILED);
    }
    setPending(false);
    for (const result of results) {
      const failure = usageRefreshFailure(result);
      if (failure) toast.error(failure);
    }
  };

  return { refresh, pending };
}
