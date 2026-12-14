import type { AIModel, Id } from "@eva/backend";
import { useQueryState } from "nuqs";
import { Sheet, SheetContent, SheetTitle } from "@vvedantb/ui";
import { ReplyThreadView } from "@/lib/components/chat/replies/ReplyThreadView";
import { useRepo } from "@/lib/contexts/RepoContext";
import { replyThreadParser } from "@/lib/search-params";

/**
 * Prototype (flag `reviewComments`): a session chat's reply thread (`?thread=`)
 * in a right-hand sheet. A project shows the same `ReplyThreadView` in its
 * side panel's Replies tab; a session has no such tab yet.
 */
export function SessionThreadSheet({
  chatId,
  model,
}: {
  chatId: Id<"sessionChats">;
  model: AIModel;
}) {
  const { repo, basePath } = useRepo();
  const [threadId, setThreadId] = useQueryState("thread", replyThreadParser);
  const close = () => void setThreadId(null);
  return (
    <Sheet
      direction="right"
      open={threadId !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent side="right" className="w-[26rem] p-0">
        <SheetTitle className="sr-only">Thread</SheetTitle>
        {threadId ? (
          <ReplyThreadView
            rootId={threadId}
            chatParentId={chatId}
            repo={{ id: repo._id, basePath }}
            model={model}
            isOpen
            onOpen={(rootId) => void setThreadId(rootId)}
            onClose={close}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
