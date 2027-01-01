import {
  formatPlayerTime,
  timelineSegments,
  type RecordingChapter,
} from "@eva/shared";

export function RecordingTimeline({
  chapters,
  duration,
  time,
  onSeek,
}: {
  chapters: RecordingChapter[];
  duration: number;
  time: number;
  onSeek: (time: number) => void;
}) {
  const progress = duration > 0 ? Math.min(time / duration, 1) * 100 : 0;
  return (
    <div className="relative flex h-5 min-w-0 flex-1 items-center">
      <input
        type="range"
        aria-label="Seek"
        aria-valuetext={formatPlayerTime(time)}
        min={0}
        max={duration}
        step="any"
        value={time}
        onChange={(event) => onSeek(event.currentTarget.valueAsNumber)}
        className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0"
      />
      <div className="flex w-full gap-0.5">
        {timelineSegments(chapters, duration, time).map((segment) => (
          <div
            key={segment.start}
            style={{ flexGrow: segment.seconds }}
            className="h-1 basis-0 overflow-hidden rounded-full bg-foreground/15"
          >
            <div
              style={{ width: `${segment.played * 100}%` }}
              className="h-full bg-foreground"
            />
          </div>
        ))}
      </div>
      <span
        style={{ left: `${progress}%` }}
        className="pointer-events-none absolute size-3 -translate-x-1/2 rounded-full bg-foreground ring-ring peer-focus-visible:ring-2"
      />
    </div>
  );
}
