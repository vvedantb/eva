import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { undoToast } from "@/lib/utils/undoToast";

/** Dismiss, in the Inbox and on the cards above the message box. */
export function useDismissNotification() {
  const archiveMany = useMutation(api.notifications.archiveMany).withOptimisticUpdate(
    (localStore, { ids }) => {
      for (const { args, value } of localStore.getAllQueries(api.needsYou.list)) {
        localStore.setQuery(
          api.needsYou.list,
          args,
          value?.filter((row) => !row.notificationId || !ids.includes(row.notificationId)),
        );
      }
      for (const { args, value } of localStore.getAllQueries(api.asks.listForChat)) {
        localStore.setQuery(
          api.asks.listForChat,
          args,
          value?.filter((ask) => !ids.includes(ask._id)),
        );
      }
    },
  );
  const unarchiveMany = useMutation(api.notifications.unarchiveMany);

  return (id: Id<"notifications">): void => {
    const dismissed = catchMutationError(
      archiveMany({ ids: [id] }),
      "Couldn't dismiss",
      "notification-dismiss",
    );
    undoToast("Dismissed", () =>
      void dismissed.then(() =>
        catchMutationError(
          unarchiveMany({ ids: [id] }),
          "Couldn't undo",
          "notification-undo",
        ),
      ),
    );
  };
}
