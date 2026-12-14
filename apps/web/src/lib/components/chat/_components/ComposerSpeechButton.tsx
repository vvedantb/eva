import { IconMicrophone, IconPlayerStop } from "@tabler/icons-react";
import { useEffect, useRef } from "react";
import { useQuery } from "convex/react";
import { api } from "@eva/backend";
import {
  CrossfadeIconSlot,
  PromptInputButton,
  getSpeechRecognition,
  usePromptInputController,
  useSpeechRecognition,
  Spinner,
} from "@vvedantb/ui";
import { useGatewayDictation } from "@/lib/hooks/useGatewayDictation";
import { useTranscriptPolish } from "@/lib/hooks/useTranscriptPolish";

/**
 * Mic control for chat composers. When voice dictation is enabled, streams
 * through AI Gateway STT; otherwise falls back to the browser Web Speech API
 * wired through the prompt controller (fixes the old textarea-query no-op).
 */
export function ComposerSpeechButton({ disabled }: { disabled?: boolean }) {
  const flags = useQuery(api.auth.getExperimentalFlags);
  const voiceEnabled = flags?.voiceDictation;
  const { textInput } = usePromptInputController();
  // The composer remounts this on submit. A stopped recogniser can still
  // deliver a last result, and a polish can still land: drop both.
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const setInput = (value: string) => {
    if (mountedRef.current) textInput.setInput(value);
  };

  if (voiceEnabled === true) {
    return (
      <GatewaySpeechButton
        disabled={disabled}
        value={textInput.value}
        setInput={setInput}
      />
    );
  }

  if (voiceEnabled === false && getSpeechRecognition()) {
    return (
      <WebSpeechButton
        disabled={disabled}
        value={textInput.value}
        setInput={setInput}
      />
    );
  }

  return null;
}

function GatewaySpeechButton({
  disabled,
  value,
  setInput,
}: {
  disabled?: boolean;
  value: string;
  setInput: (value: string) => void;
}) {
  const { isListening, isConnecting, toggle } = useGatewayDictation(setInput);
  const { isPolishing, handleToggle } = useTranscriptPolish({
    value,
    setInput,
  });

  const label = isPolishing
    ? "Polishing…"
    : isConnecting
      ? "Connecting…"
      : isListening
        ? "Stop recording"
        : "Voice input";
  const iconKey =
    isConnecting || isPolishing
      ? "connecting"
      : isListening
        ? "listening"
        : "idle";

  return (
    <PromptInputButton
      tooltip={label}
      aria-label={label}
      onClick={() => handleToggle({ isListening, toggle })}
      disabled={disabled || isPolishing}
      className={isListening && !isConnecting ? "text-destructive" : undefined}
    >
      <CrossfadeIconSlot iconKey={iconKey}>
        {iconKey === "connecting" ? (
          <Spinner variant="circle" size="sm" />
        ) : iconKey === "listening" ? (
          <IconPlayerStop className="size-4" />
        ) : (
          <IconMicrophone className="size-4" />
        )}
      </CrossfadeIconSlot>
    </PromptInputButton>
  );
}

function WebSpeechButton({
  disabled,
  value,
  setInput,
}: {
  disabled?: boolean;
  value: string;
  setInput: (value: string) => void;
}) {
  const { isListening, toggle } = useSpeechRecognition(setInput);
  const { isPolishing, handleToggle } = useTranscriptPolish({
    value,
    setInput,
  });

  const label = isPolishing
    ? "Polishing…"
    : isListening
      ? "Stop recording"
      : "Voice input";
  const iconKey = isPolishing
    ? "connecting"
    : isListening
      ? "listening"
      : "idle";

  return (
    <PromptInputButton
      tooltip={label}
      aria-label={label}
      onClick={() => handleToggle({ isListening, toggle })}
      disabled={disabled || isPolishing}
      className={isListening ? "text-destructive" : undefined}
    >
      <CrossfadeIconSlot iconKey={iconKey}>
        {iconKey === "connecting" ? (
          <Spinner variant="circle" size="sm" />
        ) : iconKey === "listening" ? (
          <IconPlayerStop className="size-4" />
        ) : (
          <IconMicrophone className="size-4" />
        )}
      </CrossfadeIconSlot>
    </PromptInputButton>
  );
}
