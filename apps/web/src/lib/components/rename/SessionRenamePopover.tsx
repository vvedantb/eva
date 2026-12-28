import type { ReactElement } from "react";
import { useAction, useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import {
  RenamePopover,
  type useRenamePopover,
} from "@/lib/components/rename/RenamePopover";

export function SessionRenamePopover({
  session,
  rename,
  align,
  children,
}: {
  session: { _id: Id<"sessions">; title: string };
  rename: ReturnType<typeof useRenamePopover>;
  align?: "start" | "end";
  children: ReactElement;
}) {
  const updateSession = useMutation(api.sessions.update);
  const suggestTitle = useAction(api.textGen.suggestSessionTitle);
  return (
    <RenamePopover
      noun="session"
      title={session.title}
      rename={rename}
      align={align}
      onSave={(title) => updateSession({ id: session._id, title })}
      onRegenerate={() => suggestTitle({ sessionId: session._id })}
    >
      {children}
    </RenamePopover>
  );
}
