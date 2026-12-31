import { api, type Id } from "@eva/backend";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";

/** Dismiss, in the Inbox and on the cards above the message box. */
export function useDismissNotification() {
  const archiveMany = useMutation(api.notifications.archiveMany);
  const unarchiveMany = useMutation(api.notifications.unarchiveMany);
  return async (id: Id<"notifications">): Promise<void> => {
    const ids = [id];
    const dismissed = archiveMany({ ids });
    dismissed.catch(() => toast.error("Couldn't dismiss", { id: "notification-dismiss" }));
    toast.success("Dismissed", {
      action: {
        label: "Undo",
        onPress: () =>
          void dismissed
            .then(() => unarchiveMany({ ids }))
            .catch(() => toast.error("Couldn't undo", { id: "notification-undo" })),
      },
    });
    await dismissed;
  };
}
