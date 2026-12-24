import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  tokenTransition,
} from "@vvedantb/ui";
import { IconSparkles } from "@tabler/icons-react";
import { AnimatePresence, m } from "motion/react";
import type { SlashItem } from "@/lib/components/mentions";
import { ComposerChip } from "../ComposerChip";

export function SkillSuggestionChips({
  chips,
  onPick,
}: {
  chips: SlashItem[];
  onPick: (item: SlashItem) => void;
}) {
  return (
    <AnimatePresence initial={false}>
      {chips.map((chip) => (
        <m.div
          key={chip.id}
          className="min-w-0"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={tokenTransition.fast}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <ComposerChip
                className="max-w-full"
                onClick={() => onPick(chip)}
                aria-label={`Add /${chip.label} to your message`}
              >
                <IconSparkles className="size-3.5 text-primary" />
                <span className="truncate">{chip.label}</span>
              </ComposerChip>
            </TooltipTrigger>
            {chip.description ? (
              <TooltipContent className="max-w-64">
                {chip.description}
              </TooltipContent>
            ) : null}
          </Tooltip>
        </m.div>
      ))}
    </AnimatePresence>
  );
}
