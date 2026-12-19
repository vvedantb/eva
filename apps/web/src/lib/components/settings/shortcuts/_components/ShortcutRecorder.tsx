import { useState } from "react";
import { cn, Button } from "@vvedantb/ui";
import { useHotkeyRecorder, type Hotkey } from "@tanstack/react-hotkeys";
import { Kbd } from "@/lib/components/ui/KeyCap";
import { slotDigitOf, type ShortcutDef } from "@/lib/hotkeys/registry";

const SLOT_HINT = "That combo needs to end in a digit from 1 to 9.";

export function ShortcutRecorder({
  def,
  binding,
  onRecord,
}: {
  def: ShortcutDef;
  binding: Hotkey;
  onRecord: (hotkey: Hotkey | null) => void;
}) {
  const [rejected, setRejected] = useState<string | null>(null);

  const recorder = useHotkeyRecorder({
    onRecord: (hotkey) => {
      if (def.slots !== undefined && slotDigitOf(hotkey) === null) {
        setRejected(SLOT_HINT);
        return;
      }
      setRejected(null);
      onRecord(hotkey);
    },
    onCancel: () => setRejected(null),
    onClear: () => {
      setRejected(null);
      onRecord(null);
    },
  });

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setRejected(null);
          if (recorder.isRecording) {
            recorder.cancelRecording();
            return;
          }
          recorder.startRecording();
        }}
        aria-label={
          recorder.isRecording
            ? `Stop changing the shortcut for ${def.name}`
            : `Change the shortcut for ${def.name}`
        }
        className={cn(
          "min-w-28 justify-center font-mono",
          recorder.isRecording && "border-primary text-primary",
        )}
      >
        {recorder.isRecording ? (
          "Press keys…"
        ) : (
          <Kbd
            hotkey={binding}
            className="border-0 bg-transparent p-0 text-current"
          />
        )}
      </Button>
      {recorder.isRecording ? (
        <p className="text-2xs text-muted-foreground">
          Esc or tap cancels · Backspace resets
        </p>
      ) : null}
      {rejected ? <p className="text-2xs text-warning">{rejected}</p> : null}
    </div>
  );
}
