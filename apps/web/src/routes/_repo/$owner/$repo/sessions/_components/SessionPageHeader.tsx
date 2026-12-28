import type { Doc } from "@eva/backend";
import { ChatHeaderRow } from "@/lib/components/ChatPageWrapper";
import { ChatComputerBadge } from "@/lib/components/computers/ChatComputerBadge";
import { HeaderActionsSlot } from "@/lib/components/HeaderActionsSlot";
import { SessionBreadcrumb } from "./SessionBreadcrumb";
import { SessionRepoBadges } from "./SessionRepoBadges";

export function SessionPageHeader({ session }: { session: Doc<"sessions"> }) {
  return (
    <ChatHeaderRow
      left={
        <>
          <div className="min-w-0 flex-1">
            <SessionBreadcrumb sessionId={session._id} title={session.title} />
          </div>
          <SessionRepoBadges sessionId={session._id} />
        </>
      }
      right={
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ChatComputerBadge sessionId={session._id} />
          <HeaderActionsSlot />
        </div>
      }
    />
  );
}
