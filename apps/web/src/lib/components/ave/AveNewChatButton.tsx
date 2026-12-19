import { useMutation } from "convex/react";
import { IconPlus } from "@tabler/icons-react";
import { api } from "@eva/backend";
import { AVE_COPY } from "@eva/shared/ave";
import { Tooltip, TooltipContent, TooltipTrigger } from "@vvedantb/ui";
import { AVE_HEADER_BUTTON_CLASS } from "@/lib/components/ave/aveHeaderButtonClass";
import { catchMutationError } from "@/lib/utils/mutationToast";

export function AveNewChatButton() {
  const reset = useMutation(api.ave.reset);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* design-check-ignore-next-line — an Ave header icon button, styled like the panel's other header buttons (AVE_HEADER_BUTTON_CLASS) */}
        <button
          type="button"
          onClick={() =>
            void catchMutationError(
              reset({}),
              AVE_COPY.newChatError,
              "ave-reset",
            ).catch(() => undefined)
          }
          aria-label={AVE_COPY.newChat}
          className={AVE_HEADER_BUTTON_CLASS}
        >
          <IconPlus size={16} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{AVE_COPY.newChat}</TooltipContent>
    </Tooltip>
  );
}
