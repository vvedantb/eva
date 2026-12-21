import { useEffect } from "react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { aveHasUnread } from "@eva/shared/ave";

export { aveHasUnread };
import { useDocumentVisible } from "@vvedantb/ui";

export function useAveUnread(): boolean {
  return aveHasUnread(
    useQuery(api.ave.getThread, {}),
    useQuery(api.ave.listMessages, {}),
  );
}

export function useMarkAveRead(visible: boolean) {
  const isActive = useDocumentVisible() && visible;
  const hasUnread = useAveUnread();
  const markRead = useMutation(api.ave.markRead);
  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (!isActive || !hasUnread) return;
    void markRead({});
  }, [isActive, hasUnread, markRead]);
  /* eslint-enable no-effect/no-event-handler */
}
