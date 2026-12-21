import { useEffect, useRef } from "react";
import { usePromptInputController } from "@vvedantb/ui";
import type { MentionTextareaHandle } from "@/lib/components/chat/MentionTextarea";

interface LocalChatDraftSyncProps {
  mentionRef: React.RefObject<MentionTextareaHandle | null>;
  initialDisplay: string;
  onSave: (tokenized: string) => void;
}

export function LocalChatDraftSync({
  mentionRef,
  initialDisplay,
  onSave,
}: LocalChatDraftSyncProps) {
  const { textInput } = usePromptInputController();
  const isMountedRef = useRef(false);

  /* eslint-disable no-effect/no-event-handler, no-effect/no-pass-data-to-parent */
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      if (textInput.value === initialDisplay) {
        return;
      }
    }

    const visible = textInput.value;
    const tokenized = mentionRef.current?.tokenize(visible) ?? visible;
    onSave(tokenized);
  }, [textInput.value]);
  /* eslint-enable no-effect/no-event-handler, no-effect/no-pass-data-to-parent */

  return null;
}
