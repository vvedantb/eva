import { api, type Id } from "@eva/backend";
import type { MessageReactionControl } from "@eva/shared/messageReactionMutations";
import { EVA_REACTOR, type MessageReactionGroup } from "@eva/shared/messageReactions";
import { Tooltip, TooltipContent, TooltipTrigger, cn } from "@vvedantb/ui";
import { useQuery } from "convex-helpers/react/cache/hooks";

/** The reactions on a message, one chip each. A click adds or removes your own. */
export function MessageReactions({
  reactions,
  className,
}: {
  reactions: MessageReactionControl;
  className?: string;
}) {
  if (reactions.groups.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {reactions.groups.map((group) => (
        <Tooltip key={group.key}>
          <TooltipTrigger asChild>
            {/* design-check-ignore-next-line — an emoji and a count in one pill; Button would force control height */}
            <button
              type="button"
              aria-pressed={group.mine}
              aria-label={`${group.label}, ${group.by.length}`}
              onClick={() => reactions.onToggle(group.key)}
              className={cn(
                "motion-press flex h-6 items-center gap-1 rounded-full px-2 text-xs tabular-nums outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35 active:scale-[0.96]",
                group.mine
                  ? "bg-accent-soft text-accent-soft-foreground ring-1 ring-inset ring-primary/50"
                  : "bg-surface-secondary text-muted-foreground hover:bg-accent-soft",
              )}
            >
              <span aria-hidden>{group.emoji}</span>
              {group.by.length}
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <ReactorNames group={group} />
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

function ReactorNames({ group }: { group: MessageReactionGroup<Id<"users">> }) {
  const viewerId = useQuery(api.auth.me);
  const ids = group.by.flatMap((id) =>
    id === EVA_REACTOR || id === viewerId ? [] : [id],
  );
  const people = useQuery(api.users.getMany, ids.length > 0 ? { ids } : "skip");
  if (ids.length > 0 && people === undefined) return group.label;
  const names = [
    ...(group.mine ? ["You"] : []),
    ...(group.by.includes(EVA_REACTOR) ? ["Eva"] : []),
    ...(people ?? []).map((user) => user.fullName ?? user.firstName ?? "Someone"),
  ];
  return <span data-pii>{new Intl.ListFormat("en").format(names)}</span>;
}
