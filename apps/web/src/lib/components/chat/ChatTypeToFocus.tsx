import { useEffect, useRef } from "react";
import { usePromptInputController } from "@vvedantb/ui";
import { isEditorValueEmpty } from "@/lib/components/mentions";
import type { MentionTextareaHandle } from "@/lib/components/chat/MentionTextarea";
import { isComposerVisible } from "@/lib/components/chat/_components/composerVisibility";
import { COMPOSER_FOCUS_EVENT } from "@/lib/components/chat/composerFocusRequest";

interface ChatTypeToFocusProps {
  mentionRef: React.RefObject<MentionTextareaHandle | null>;
}

export function ChatTypeToFocus({ mentionRef }: ChatTypeToFocusProps) {
  const controller = usePromptInputController();

  const valueRef = useRef(controller.textInput.value);
  const inputValue = controller.textInput.value;
  const setInput = controller.textInput.setInput;

  useEffect(() => {
    valueRef.current = inputValue;
  }, [inputValue]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key.length !== 1) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.isComposing) return;
      if (isEditableTarget(event.target)) return;
      if (!isComposerVisible(mentionRef.current?.getElement())) return;

      event.preventDefault();
      const current = valueRef.current;
      setInput((isEditorValueEmpty(current) ? "" : current) + event.key);
      mentionRef.current?.focus();
    };

    const handleFocusRequest = () => {
      if (isComposerVisible(mentionRef.current?.getElement())) {
        mentionRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener(COMPOSER_FOCUS_EVENT, handleFocusRequest);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener(COMPOSER_FOCUS_EVENT, handleFocusRequest);
    };
  }, [setInput, mentionRef]);

  return null;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}
