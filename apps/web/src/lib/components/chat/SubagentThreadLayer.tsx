import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { ReactNode } from "react";
import { useQueryState } from "nuqs";
import { cn, OpenSubagentContext } from "@vvedantb/ui";
import { subagentParser } from "@/lib/search-params";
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
  const simpleChatActivity = useSimpleViewPart("chatActivity");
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
          stepsFolded: message.stepsFolded === true,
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
  const isOpen = agent !== undefined;

  const openSubagent = simpleChatActivity
    ? undefined
    : (toolUseId: string) => void setSubagentId(toolUseId);

  return (
    <OpenSubagentContext value={openSubagent}>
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
        ) : null}
        {stopDialog}
      </div>
    </OpenSubagentContext>
  );
}
