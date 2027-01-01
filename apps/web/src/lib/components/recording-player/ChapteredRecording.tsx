import { useState } from "react";
import { formatPlayerTime, type RecordingItem } from "@eva/shared";
import { Button, cn, Dialog, DialogContent, DialogTitle } from "@vvedantb/ui";
import { IconPlayerPlay } from "@vvedantb/ui/icons";
import { RecordingPlayer } from "./RecordingPlayer";

export function ChapteredRecording({ recording }: { recording: RecordingItem }) {
  const [open, setOpen] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  const title = recording.caption ?? "Recording";

  return (
    <>
      <Button
        variant="ghost"
        aria-label={`Play ${title}`}
        onClick={() => setOpen(true)}
        className={cn(
          "media-outline group relative block h-auto w-full overflow-hidden rounded-surface p-0 font-normal",
          "motion-press hover:bg-transparent active:scale-[0.99]",
        )}
      >
        <video
          src={recording.url}
          muted
          playsInline
          preload="metadata"
          tabIndex={-1}
          onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
          className="w-full"
        />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-background/80 text-foreground ring-1 ring-foreground/20 transition-colors group-hover:bg-background">
            <IconPlayerPlay size={22} />
          </span>
        </span>
        {duration === null ? null : (
          <span className="absolute bottom-2 left-2 rounded-full bg-background/80 px-2 py-0.5 text-xs tabular-nums text-foreground ring-1 ring-foreground/20">
            {formatPlayerTime(duration)}
          </span>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:w-[96vw] sm:max-w-7xl">
          <DialogTitle className="truncate px-4 py-5 pr-12 text-sm leading-5">
            {title}
          </DialogTitle>
          <RecordingPlayer recording={recording} />
        </DialogContent>
      </Dialog>
    </>
  );
}
