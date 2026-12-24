import { api } from "@eva/backend";
import { useMutation } from "convex/react";
import { IconSparkles } from "@tabler/icons-react";
import type { ChatReadParentId } from "@eva/shared/chatReadState";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { ComposerChip } from "./ComposerChip";

export function RecapChatChip({ parentId }: { parentId: ChatReadParentId }) {
  const requestFull = useMutation(api.chatRecaps.requestFull);
  return (
    <ComposerChip
      onClick={() => {
        catchMutationError(
          requestFull({ parentId }),
          "Couldn't recap this chat",
          "recap-chat",
        ).catch(() => undefined);
      }}
    >
      <IconSparkles className="size-3.5 shrink-0 text-muted-foreground" />
      Recap chat
    </ComposerChip>
  );
}
