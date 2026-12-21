import { IconMessages } from "@tabler/icons-react";
import { useQueryState } from "nuqs";
import {
  MESSAGE_LINK_PARAM,
  REPLY_THREAD_LINK_PARAM,
} from "@eva/shared/messageLink";
import { useRepo } from "@/lib/contexts/RepoContext";
import { messageLinkParser, replyThreadParser } from "@/lib/search-params";
import { KeepAlivePane } from "@/lib/components/sandbox/KeepAlivePane";
import type { SandboxChatBinding } from "@/lib/components/chat/sandboxChatBinding";
import { sandboxChatKeys } from "@/lib/components/chat/sandboxChatTurn";
import type { SandboxTabDescriptor } from "@/routes/_repo/$owner/$repo/sessions/_components/SandboxTabTrigger";
import { ReplyThreadList } from "./ReplyThreadList";
import { ReplyThreadView } from "./ReplyThreadView";

/** The Replies rail tab every sandbox chat's panel shows. */
export const REPLIES_TAB: SandboxTabDescriptor = {
  value: "replies",
  label: "Replies",
  icon: { kind: "component", Icon: IconMessages },
};

/**
 * A sandbox chat's Replies tab: the open thread (`?thread=`), else the chat's
 * threads. Back from a thread returns to the list.
 */
export function RepliesPane({
  binding,
  active,
}: {
  binding: SandboxChatBinding;
  active: boolean;
}) {
  const { repo, basePath } = useRepo();
  const [threadId, setThreadId] = useQueryState(
    REPLY_THREAD_LINK_PARAM,
    replyThreadParser,
  );
  const [, setLinkedMessage] = useQueryState(
    MESSAGE_LINK_PARAM,
    messageLinkParser,
  );
  const { parentId } = sandboxChatKeys(binding.entity);
  return (
    <KeepAlivePane
      active={active}
      className="flex h-full min-h-0 flex-col overflow-hidden"
    >
      {parentId ? (
        threadId ? (
          <ReplyThreadView
            rootId={threadId}
            chatParentId={parentId}
            repo={{ id: repo._id, basePath }}
            model={binding.model}
            isOpen={active}
            onOpen={(rootId) => {
              void setThreadId(rootId);
              void setLinkedMessage(rootId);
            }}
            onBack={() => void setThreadId(null, { history: "replace" })}
          />
        ) : (
          <ReplyThreadList
            chatParentId={parentId}
            onOpen={(rootId) => void setThreadId(rootId)}
          />
        )
      ) : null}
    </KeepAlivePane>
  );
}
