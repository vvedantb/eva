import { useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Doc, type Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { IconUserShare, IconX } from "@tabler/icons-react";
import {
  Badge,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { getUserDisplayName } from "@eva/shared/taskDetail";
import { taskReviewActions, taskReviewMark } from "@eva/shared/taskReview";
import { CHAT_HEADER_ACTIONS_CLASS } from "@/lib/components/ChatPageWrapper";
import { catchMutationError } from "@/lib/utils/mutationToast";

type Users = FunctionReturnType<typeof api.users.listAll> | undefined;

/**
 * The task header's review controls: Request review (the maker), Approve and
 * Request changes (the named reviewer), Reassign and Cancel review, plus the
 * mark the maker sees once the reviewer answers. Which show follows
 * `taskReviewActions`, the same rule the mutations enforce.
 */
export function TaskReviewActions({
  task,
  users,
  readOnly,
}: {
  task: Doc<"agentTasks">;
  users: Users;
  readOnly: boolean;
}) {
  const viewerId = useQuery(api.auth.me);
  const requestReview = useMutation(api.agentTasks.requestReview);
  const reassignReview = useMutation(api.agentTasks.reassignReview);
  const cancelReview = useMutation(api.agentTasks.cancelReview);
  const approveReview = useMutation(api.agentTasks.approveReview);
  const requestChanges = useMutation(api.agentTasks.requestReviewChanges);
  const [note, setNote] = useState("");
  const [changesOpen, setChangesOpen] = useState(false);

  if (readOnly) return null;
  const actions = taskReviewActions(task, viewerId ?? undefined);
  const mark = taskReviewMark(task);
  const anyAction = Object.values(actions).some(Boolean);
  if (!anyAction && mark === undefined) return null;

  const candidates = (users ?? []).filter(
    (user) => user._id !== task.createdBy && user._id !== task.assignedTo,
  );

  return (
    <div className="flex shrink-0 items-center gap-2">
      {actions.requestReview ? (
        <PersonPicker
          label="Request review"
          primary
          people={candidates}
          onPick={(reviewerId) =>
            void catchMutationError(
              requestReview({ id: task._id, reviewerId }),
              "Couldn't request the review",
              "task-request-review",
            )
          }
        />
      ) : null}
      {actions.approve ? (
        <Button
          size="sm"
          onClick={() =>
            void catchMutationError(
              approveReview({ id: task._id }),
              "Couldn't approve",
              "task-approve-review",
            )
          }
        >
          Approve
        </Button>
      ) : null}
      <div className={CHAT_HEADER_ACTIONS_CLASS}>
        {mark !== undefined ? (
          <Badge variant="secondary" className="px-2 text-xs font-normal">
            {mark}
          </Badge>
        ) : null}
        {actions.requestChanges ? (
          <Popover open={changesOpen} onOpenChange={setChangesOpen}>
            <PopoverTrigger asChild>
              <Button size="sm" variant="ghost">
                Request changes
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 space-y-2">
              <Textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="What should change?"
                rows={3}
                autoFocus
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={note.trim().length === 0}
                  onClick={() => {
                    const sent = note;
                    setChangesOpen(false);
                    setNote("");
                    void catchMutationError(
                      requestChanges({ id: task._id, note: sent }),
                      "Couldn't request changes",
                      "task-request-changes",
                    );
                  }}
                >
                  Send
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        ) : null}
        {actions.reassign ? (
          <PersonPicker
            label="Reassign"
            icon={<IconUserShare size={16} />}
            people={candidates}
            onPick={(reviewerId) =>
              void catchMutationError(
                reassignReview({ id: task._id, reviewerId }),
                "Couldn't reassign the review",
                "task-reassign-review",
              )
            }
          />
        ) : null}
        {actions.cancel ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Cancel review"
                onClick={() =>
                  void catchMutationError(
                    cancelReview({ id: task._id }),
                    "Couldn't cancel the review",
                    "task-cancel-review",
                  )
                }
              >
                <IconX size={16} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Cancel review</TooltipContent>
          </Tooltip>
        ) : null}
      </div>
    </div>
  );
}

function PersonPicker({
  label,
  primary = false,
  icon,
  people,
  onPick,
}: {
  label: string;
  primary?: boolean;
  icon?: ReactNode;
  people: NonNullable<Users>;
  onPick: (userId: Id<"users">) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {icon === undefined ? (
        <PopoverTrigger asChild>
          <Button size="sm" variant={primary ? "default" : "ghost"}>
            {label}
          </Button>
        </PopoverTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button size="sm" variant="ghost" aria-label={label}>
                {icon}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      )}
      <PopoverContent
        align="end"
        className="max-h-72 w-60 overflow-y-auto p-1 scrollbar"
      >
        {people.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">
            No one else on this repo
          </p>
        ) : (
          people.map((person) => (
            <Button
              key={person._id}
              size="sm"
              variant="ghost"
              className="w-full justify-start"
              onClick={() => {
                setOpen(false);
                onPick(person._id);
              }}
            >
              {getUserDisplayName(person)}
            </Button>
          ))
        )}
      </PopoverContent>
    </Popover>
  );
}
