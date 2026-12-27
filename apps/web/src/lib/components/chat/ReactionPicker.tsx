import { useState } from "react";
import type { MessageReactionControl } from "@eva/shared/messageReactionMutations";
import {
  MESSAGE_REACTION_KEYS,
  MESSAGE_REACTIONS,
} from "@eva/shared/messageReactions";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
} from "@vvedantb/ui";
import { IconMoodSmile } from "@tabler/icons-react";

const REACT_LABEL = "Add reaction";

/** The smiley button on a message: opens the emoji row, and a pick closes it. */
export function ReactionPicker({
  reactions,
  buttonClassName,
}: {
  reactions: MessageReactionControl;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <PopoverTrigger asChild>
          <TooltipTrigger asChild>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={REACT_LABEL}
              className={buttonClassName}
            >
              <IconMoodSmile className="size-3.5" aria-hidden />
            </Button>
          </TooltipTrigger>
        </PopoverTrigger>
        <TooltipContent>{REACT_LABEL}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="flex w-auto gap-0.5 p-1">
        {MESSAGE_REACTION_KEYS.map((key) => {
          const { emoji, label } = MESSAGE_REACTIONS[key];
          const mine = reactions.groups.some(
            (group) => group.key === key && group.mine,
          );
          return (
            <Tooltip key={key}>
              <TooltipTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={label}
                  aria-pressed={mine}
                  className={cn("size-10 text-2xl leading-none", mine && "bg-accent-soft")}
                  onClick={() => {
                    reactions.onToggle(key);
                    setOpen(false);
                  }}
                >
                  {emoji}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{label}</TooltipContent>
            </Tooltip>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
