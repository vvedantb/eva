import { useState } from "react";
import { useWhileMounted } from "@eva/shared/whileMounted";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { api, type Id } from "@eva/backend";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Spinner,
  convexErrorMessage,
  toast,
} from "@vvedantb/ui";
import { MarqueeOnHover } from "@/lib/components/MarqueeOnHover";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

export function useGroupIntoProjectDialog(session: {
  _id: Id<"sessions">;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const dialog = open ? (
    <GroupIntoProjectDialog session={session} onClose={() => setOpen(false)} />
  ) : null;
  return { open: () => setOpen(true), dialog };
}

function GroupIntoProjectDialog({
  session,
  onClose,
}: {
  session: { _id: Id<"sessions">; title: string };
  onClose: () => void;
}) {
  const targets = useQuery(api.sessions.moveTargets, {
    sessionId: session._id,
  });
  const groupIntoProject = useMutation(api.sessions.groupIntoProject);
  const navigate = useNavigate();
  const [picked, setPicked] = useState<ReadonlySet<Id<"sessions">>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  const closeAfterSave = useWhileMounted(onClose);

  const toggle = (id: Id<"sessions">) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submit = () => {
    setIsSaving(true);
    const toastId = "session-group-into-project";
    groupIntoProject({ sessionIds: [session._id, ...picked] }).then(
      ({ href }) => {
        closeAfterSave();
        if (href && isInternalAppHref(href)) {
          void navigate(hrefToNavigateOptions(href));
        }
      },
      (error) => {
        toast.error(convexErrorMessage(error, "Couldn't create the project"), {
          id: toastId,
        });
        setIsSaving(false);
      },
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Group into project</DialogTitle>
        </DialogHeader>
        <div className="max-h-80 space-y-1 overflow-y-auto">
          <label className="flex items-center gap-2 rounded-menu-item bg-surface-secondary px-2 py-1.5 text-sm">
            <Checkbox checked disabled aria-label={session.title} />
            <MarqueeOnHover className="min-w-0 flex-1">
              {session.title}
            </MarqueeOnHover>
          </label>
          {targets === undefined ? (
            <div className="flex justify-center py-4">
              <Spinner size="sm" />
            </div>
          ) : targets.sessions.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No other sessions
            </p>
          ) : (
            targets.sessions.map((other) => (
              <label
                key={other._id}
                className="flex cursor-pointer items-center gap-2 rounded-menu-item px-2 py-1.5 text-sm hover:bg-surface-secondary/60"
              >
                <Checkbox
                  checked={picked.has(other._id)}
                  onCheckedChange={() => toggle(other._id)}
                  aria-label={other.title}
                />
                <MarqueeOnHover className="min-w-0 flex-1">
                  {other.title}
                </MarqueeOnHover>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {other.repoLabel}
                </span>
              </label>
            ))
          )}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={isSaving || picked.size === 0}
          >
            {isSaving ? <Spinner size="sm" /> : null}
            Create project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
