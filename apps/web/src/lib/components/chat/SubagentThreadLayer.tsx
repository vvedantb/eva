import type { ReactNode } from "react";
import { useQueryState } from "nuqs";
import { cn, OpenSubagentContext } from "@vvedantb/ui";
import {
  coordinatorExchangeParser,
  subagentParser,
  viewSystemMessageParser,
} from "@/lib/search-params";
import { useSimpleView } from "@/lib/hooks/useSimpleView";
import {
  deriveSubagents,
  subagentTone,
} from "@/lib/components/sandbox/agentActivity";
import type { ChatBodyMessage } from "./chatBodyUtils";
import type { SandboxChatSurface } from "./sandboxChatSurface";
import { useStopBackgroundAgent } from "./useStopBackgroundAgent";
import {
  SubagentThreadView,
  type SubagentSource,
} from "./_components/SubagentThreadView";
import { CoordinatorExchangeView } from "./_components/CoordinatorExchangeView";
import { SystemMessageView } from "./_components/SystemMessageView";
import { OpenCoordinatorExchangeContext } from "./CoordinatorMessageLine";
import { ViewSystemMessageContext } from "./SystemMessageLine";

/**
 * Wraps a sandbox chat (session, quick task, project) so any of its subagents
 * can open as a child thread over it (`?subagent=<toolUseId>`). Subtask rows in
 * the timeline and the background agents chip open it through
 * `OpenSubagentContext`. A "Message from" line opens the read-only coordinator
 * ↔ task thread the same way (`?exchange=<taskId>`,
 * `OpenCoordinatorExchangeContext`). "View message" on a system line opens
 * that message read-only (`?viewMessage=<messageId>`,
 * `ViewSystemMessageContext`).
 *
 * The chat stays mounted underneath — hidden and inert — so its scroll place,
 * draft and subscriptions survive the round trip. An id this chat does not
 * know is ignored, so a stale link just shows the parent chat.
 */
export function SubagentThreadLayer({
  surface,
  parentTitle,
  messages,
  streamingActivity,
  sandboxRunning,
  onOpenFile,
  children,
}: {
  surface: SandboxChatSurface;
  parentTitle: string;
  messages: ReadonlyArray<ChatBodyMessage>;
  streamingActivity: string | undefined;
  sandboxRunning: boolean;
  onOpenFile?: (path: string) => void;
  children: ReactNode;
}) {
  const [subagentId, setSubagentId] = useQueryState("subagent", subagentParser);
  const [exchangeTaskId, setExchangeTaskId] = useQueryState(
    "exchange",
    coordinatorExchangeParser,
  );
  const [viewMessageId, setViewMessageId] = useQueryState(
    "viewMessage",
    viewSystemMessageParser,
  );
  const simpleView = useSimpleView();
  const { requestStop, stopDialog } = useStopBackgroundAgent(surface.entity);

  const sources: SubagentSource[] = [];
  let liveActivity: string | undefined;
  if (subagentId) {
    if (surface.isExecuting && streamingActivity?.includes(subagentId)) {
      liveActivity = streamingActivity;
    }
    const runningMessageId = liveActivity
      ? messages.filter((message) => !message.isSystemAlert).at(-1)?._id
      : undefined;
    for (const message of messages) {
      if (message._id === runningMessageId) continue;
      if (message.activityLog?.includes(subagentId)) {
        sources.push({
          messageId: message._id,
          activityLog: message.activityLog,
        });
      }
    }
  }
  const agent = subagentId
    ? deriveSubagents({
        activityLogs: sources.map((source) => source.activityLog),
        streamingActivity: liveActivity,
        backgroundAgents: surface.backgroundAgents?.filter(
          (entry) => entry.toolUseId === subagentId,
        ),
        sandboxRunning,
      }).find((candidate) => candidate.toolUseId === subagentId)
    : undefined;
  const isOpen =
    agent !== undefined || exchangeTaskId !== null || viewMessageId !== null;

  const openSubagent = simpleView
    ? undefined
    : (toolUseId: string) => void setSubagentId(toolUseId);

  return (
    <OpenSubagentContext value={openSubagent}>
      <OpenCoordinatorExchangeContext
        value={(taskId) => void setExchangeTaskId(taskId)}
      >
        <ViewSystemMessageContext
          value={(messageId) => void setViewMessageId(messageId)}
        >
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              inert={isOpen}
              aria-hidden={isOpen || undefined}
              className={cn("flex min-h-0 flex-1 flex-col", isOpen && "invisible")}
            >
              {children}
            </div>
            {agent ? (
              <SubagentThreadView
                agent={agent}
                parentTitle={parentTitle}
                sources={sources}
                liveActivity={liveActivity}
                canStop={
                  subagentTone(agent.status) === "active" &&
                  agent.backgrounded &&
                  !surface.isReadOnly
                }
                onRequestStop={requestStop}
                onClose={() => void setSubagentId(null, { history: "replace" })}
                onOpenFile={onOpenFile}
              />
            ) : exchangeTaskId !== null ? (
              <CoordinatorExchangeView
                taskId={exchangeTaskId}
                parentTitle={parentTitle}
                onClose={() =>
                  void setExchangeTaskId(null, { history: "replace" })
                }
              />
            ) : viewMessageId !== null ? (
              <SystemMessageView
                messageId={viewMessageId}
                parentTitle={parentTitle}
                onClose={() =>
                  void setViewMessageId(null, { history: "replace" })
                }
              />
            ) : null}
            {stopDialog}
          </div>
        </ViewSystemMessageContext>
      </OpenCoordinatorExchangeContext>
    </OpenSubagentContext>
  );
}
