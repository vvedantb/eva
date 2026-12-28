import { useState } from "react";
import type { Doc } from "@eva/backend";
import { archiveCopy, deletedChatFilesLine } from "@eva/shared";
import { Button } from "@vvedantb/ui";
import { useTaskArchive } from "@/lib/components/quick-tasks/_components/ArchiveTaskDialog";

/** Takes the place of the message box in a deleted chat. */
export function DeletedChatBar({
  session,
}: {
  session: Pick<
    Doc<"sessions">,
    "_id" | "sandboxId" | "sandboxStartAttempt" | "controlsComputer" | "archive"
  >;
}) {
  const { unarchive } = useTaskArchive();
  const [isRestoring, setIsRestoring] = useState(false);
  const copy = archiveCopy("task");
  const files = deletedChatFilesLine(session);

  const restore = async () => {
    setIsRestoring(true);
    await unarchive([session._id]);
    setIsRestoring(false);
  };

  return (
    <div className="mx-auto w-full max-w-3xl p-3 md:p-4">
      <div className="flex items-center gap-3 rounded-surface bg-card p-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">{copy.state}</p>
          {files ? (
            <p className="text-xs tabular-nums text-muted-foreground">{files}</p>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="secondary"
          loading={isRestoring}
          onClick={() => void restore()}
        >
          {copy.restore}
        </Button>
      </div>
    </div>
  );
}
