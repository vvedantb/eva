import { useState } from "react";
import { Text, View } from "react-native";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import {
  taskReviewActions,
  taskReviewMark,
  type TaskReviewSubject,
} from "@eva/shared/taskReview";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button, Textarea } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { FooterSheet } from "@/chat/ComposerFooter";
import { ReviewerSheet } from "@/quickTasks/OptionChips";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

/**
 * The web `TaskReviewActions` on a phone: Request review (the maker), Approve
 * and Request changes (the reviewer), Reassign and Cancel review, and the
 * mark once the reviewer answers. Same rule as the web and the mutations.
 */
export function TaskReviewBar({
  task,
  users,
  readOnly,
}: {
  task: TaskReviewSubject & { _id: Id<"agentTasks"> };
  users: User[] | undefined;
  readOnly: boolean;
}) {
  const scheme = useScheme();
  const viewerId = useQuery(api.auth.me, {});
  const requestReview = useMutation(api.agentTasks.requestReview);
  const reassignReview = useMutation(api.agentTasks.reassignReview);
  const cancelReview = useMutation(api.agentTasks.cancelReview);
  const approveReview = useMutation(api.agentTasks.approveReview);
  const requestChanges = useMutation(api.agentTasks.requestReviewChanges);
  const [picking, setPicking] = useState<"request" | "reassign" | null>(null);
  const [changesOpen, setChangesOpen] = useState(false);
  const [note, setNote] = useState("");

  if (readOnly) return null;
  const actions = taskReviewActions(task, viewerId ?? undefined);
  const mark = taskReviewMark(task);
  if (!Object.values(actions).some(Boolean) && mark === undefined) return null;

  const others = (users ?? []).filter((user) => user._id !== task.createdBy && user._id !== task.assignedTo);
  const fail = (message: string) => () => toast.error(message);
  const pick = (reviewerId: Id<"users"> | undefined) => {
    if (reviewerId === undefined) return;
    if (picking === "request") {
      requestReview({ id: task._id, reviewerId }).catch(fail("Couldn't request the review"));
    } else {
      reassignReview({ id: task._id, reviewerId }).catch(fail("Couldn't reassign the review"));
    }
  };

  return (
    <>
      <View className="mt-3 flex-row flex-wrap items-center gap-2">
        {mark !== undefined ? (
          <Text className="font-instrument-sans-medium text-xs" style={{ color: EVA_THEME[scheme].mutedForeground }}>
            {mark}
          </Text>
        ) : null}
        {actions.requestReview ? (
          <Button size="sm" fullWidth={false} onPress={() => setPicking("request")}>
            Request review
          </Button>
        ) : null}
        {actions.approve ? (
          <Button
            size="sm"
            fullWidth={false}
            onPress={() => approveReview({ id: task._id }).catch(fail("Couldn't approve"))}
          >
            Approve
          </Button>
        ) : null}
        {actions.requestChanges ? (
          <Button size="sm" variant="secondary" fullWidth={false} onPress={() => setChangesOpen(true)}>
            Request changes
          </Button>
        ) : null}
        {actions.reassign ? (
          <Button size="sm" variant="secondary" fullWidth={false} onPress={() => setPicking("reassign")}>
            Reassign
          </Button>
        ) : null}
        {actions.cancel ? (
          <Button
            size="sm"
            variant="secondary"
            fullWidth={false}
            onPress={() => cancelReview({ id: task._id }).catch(fail("Couldn't cancel the review"))}
          >
            Cancel review
          </Button>
        ) : null}
      </View>
      <ReviewerSheet
        open={picking !== null}
        onOpenChange={(open) => setPicking(open ? picking : null)}
        users={others}
        value={undefined}
        onChange={pick}
        title={picking === "reassign" ? "Reassign review" : "Request review"}
        anyRole
      />
      <FooterSheet open={changesOpen} onOpenChange={setChangesOpen} title="Request changes">
        <View className="gap-3 px-2 pb-2">
          <Textarea
            autoFocus
            value={note}
            onChangeText={setNote}
            placeholder="What should change?"
            accessibilityLabel="What should change"
          />
          <Button
            disabled={note.trim().length === 0}
            onPress={() => {
              const sent = note;
              setChangesOpen(false);
              setNote("");
              requestChanges({ id: task._id, note: sent }).catch(fail("Couldn't request changes"));
            }}
          >
            Send
          </Button>
        </View>
      </FooterSheet>
    </>
  );
}
