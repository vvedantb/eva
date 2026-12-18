import { useEffect, useRef } from "react";
import { usePromptInputController } from "@vvedantb/ui";

export function PromptInputTypingBridge({
  onActivity,
  onIdle,
}: {
  onActivity: () => void;
  onIdle: () => void;
}) {
  const { textInput } = usePromptInputController();
  const value = textInput.value;

  const seenInitial = useRef(false);

  useEffect(() => {
    if (!seenInitial.current) {
      seenInitial.current = true;
      return;
    }
    if (value.trim().length > 0) onActivity();
    else onIdle();
  }, [value, onActivity, onIdle]);

  return null;
}
