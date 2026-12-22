import { useEffect, useRef } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { usePromptInputController } from "@vvedantb/ui";
import { useDraftAutosave } from "@/lib/hooks/useDraftAutosave";
import { decideDraftPull, rememberOwnSave } from "@eva/shared";
import type { MentionTextareaHandle } from "@/lib/components/chat/MentionTextarea";
import type { ChatDraftTarget } from "./useChatDraftSeed";

interface ChatDraftSyncProps {
  target: ChatDraftTarget;
  mentionRef: React.RefObject<MentionTextareaHandle | null>;
  initialDisplay: string;
}

export function ChatDraftSync({
  target,
  mentionRef,
  initialDisplay,
}: ChatDraftSyncProps) {
  const { textInput } = usePromptInputController();
  const { save } = useDraftAutosave(target, mentionRef);
  const remoteContent = useQuery(api.drafts.getForTarget, { target });

  const isMountedRef = useRef(false);
  const savedContentsRef = useRef<string[]>([]);

  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    const tokenized =
      mentionRef.current?.tokenize(textInput.value) ?? textInput.value;
    savedContentsRef.current = rememberOwnSave(
      savedContentsRef.current,
      tokenized,
    );

    if (!isMountedRef.current) {
      isMountedRef.current = true;
      if (textInput.value === initialDisplay) {
        return;
      }
    }

    save(textInput.value);
  }, [textInput.value]);
  /* eslint-enable no-effect/no-event-handler */

  useEffect(() => {
    const decision = decideDraftPull({
      remoteContent,
      editorValue: textInput.value,
      ownSaves: savedContentsRef.current,
    });
    if (!decision.apply) return;

    mentionRef.current?.addTokenMap(decision.tokenMap);
    textInput.setInput(decision.displayText);
  }, [remoteContent]);

  return null;
}
