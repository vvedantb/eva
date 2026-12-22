import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import { asProjectTaskSource } from "@eva/shared";
import { compactRelativeTime } from "@eva/shared/dates";
import { IconFile } from "@tabler/icons-react";
import {
  SessionSourceEmpty,
  SessionSourceList,
  SessionSourceRow,
} from "@/lib/components/sandbox/SessionSourcePane";
import { ChatSourceLink } from "@/lib/components/sandbox/ChatSourceBadge";

type DocRow = FunctionReturnType<typeof api.docs.listForSource>[number];

export function DocumentList({
  docs,
  emptyDescription,
  onOpen,
  showTaskSource = false,
}: {
  docs: DocRow[];
  emptyDescription: string;
  onOpen: (docId: string) => void;
  showTaskSource?: boolean;
}) {
  if (docs.length === 0) {
    return (
      <SessionSourceEmpty
        icon={<IconFile size={20} />}
        title="No documents yet"
        description={emptyDescription}
      />
    );
  }
  return (
    <SessionSourceList>
      {docs.map((doc) => {
        const taskSource = showTaskSource
          ? asProjectTaskSource(doc.source)
          : null;
        return (
          <SessionSourceRow
            key={doc._id}
            title={doc.title}
            preview={doc.contentPreview ?? null}
            timeLabel={compactRelativeTime(doc.updatedAt)}
            icon={<IconFile size={16} />}
            link={<button type="button" onClick={() => onOpen(doc._id)} />}
            trailing={
              taskSource ? (
                <ChatSourceLink source={taskSource} sandboxTab="documents" />
              ) : undefined
            }
          />
        );
      })}
    </SessionSourceList>
  );
}
