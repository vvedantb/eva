import { useQuery, useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  Button,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  CrossfadeIcon,
} from "@vvedantb/ui";
import { IconBell, IconBellFilled } from "@tabler/icons-react";
import { UserInitials } from "@eva/shared/user-initials";
import { getUserDisplayName, taskSubscriptionView } from "@eva/shared/taskDetail";

/**
 * The header bell: filled while you follow the task, outline otherwise. Its
 * menu toggles your own subscription ("You") and, below, each teammate's.
 * Subscribers hear about status changes and PR events.
 */
export function TaskSubscribers({ taskId }: { taskId: Id<"agentTasks"> }) {
  const currentUserId = useQuery(api.auth.me);
  const users = useQuery(api.users.listAll);
  const subscribers = useQuery(api.taskSubscribers.listByTask, { taskId });
  const setSubscription = useMutation(api.taskSubscribers.setSubscription);

  if (subscribers === undefined) return null;

  const { ids, isSubscribed, you, others } = taskSubscriptionView(
    subscribers.map((sub) => sub.userId),
    currentUserId,
    users,
  );
  const label = isSubscribed ? "Subscribed" : "Subscribe";

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={label}>
              <CrossfadeIcon
                show={isSubscribed}
                variant="soft"
                trueKey="subscribed"
                falseKey="subscribe"
                className="relative flex size-4 items-center justify-center"
                whenTrue={<IconBellFilled size={16} />}
                whenFalse={<IconBell size={16} />}
              />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuCheckboxItem
          checked={isSubscribed}
          disabled={!currentUserId}
          onCheckedChange={(checked) =>
            void setSubscription({ taskId, subscribed: checked })
          }
        >
          <div className="flex items-center gap-1.5">
            {you ? (
              <UserInitials
                user={you}
                size="sm"
                hideLastSeen
                disableProfileCard
              />
            ) : null}
            <span>You</span>
          </div>
        </DropdownMenuCheckboxItem>
        {others.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Subscribers</DropdownMenuLabel>
            {others.map((user) => (
              <DropdownMenuCheckboxItem
                key={user._id}
                checked={ids.has(user._id)}
                onCheckedChange={(checked) =>
                  void setSubscription({
                    taskId,
                    userId: user._id,
                    subscribed: checked,
                  })
                }
              >
                <div className="flex items-center gap-1.5">
                  <UserInitials
                    user={user}
                    size="sm"
                    hideLastSeen
                    disableProfileCard
                  />
                  <span data-pii>{getUserDisplayName(user)}</span>
                </div>
              </DropdownMenuCheckboxItem>
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
