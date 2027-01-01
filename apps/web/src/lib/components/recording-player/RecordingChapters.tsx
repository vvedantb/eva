import {
  activeChapterIndex,
  chapterTally,
  formatPlayerTime,
  type RecordingChapter,
} from "@eva/shared";
import { Button, cn } from "@vvedantb/ui";
import { IconCheck, IconX } from "@vvedantb/ui/icons";

export function RecordingChapters({
  chapters,
  time,
  onSeek,
}: {
  chapters: RecordingChapter[];
  time: number;
  onSeek: (time: number) => void;
}) {
  const active = activeChapterIndex(chapters, time);
  const tally = chapterTally(chapters);

  return (
    <section
      aria-label="Chapters"
      className="flex min-h-0 flex-col md:relative md:w-64 md:shrink-0"
    >
      <div className="flex min-h-0 flex-col md:absolute md:inset-0">
        <ol className="max-h-[40dvh] min-h-0 flex-1 overflow-y-auto px-2 scrollbar [scrollbar-gutter:stable] md:max-h-none">
          {chapters.map((chapter, index) => (
            <li key={index}>
              <Button
                variant="ghost"
                aria-current={index === active ? "step" : undefined}
                onClick={() => onSeek(chapter.at)}
                className={cn(
                  "h-auto w-full items-start justify-start gap-2.5 whitespace-normal rounded-control px-2.5 py-2 text-left text-sm font-normal",
                  index === active && "bg-surface-secondary text-foreground",
                )}
              >
                <ChapterMark chapter={chapter} number={index + 1} />
                <span className="min-w-0 flex-1 text-pretty">{chapter.title}</span>
                <span className="text-xs leading-5 tabular-nums text-muted-foreground">
                  {formatPlayerTime(chapter.at)}
                </span>
              </Button>
            </li>
          ))}
        </ol>
        {tally ? (
          <p
            className={cn(
              "px-4.5 py-3 text-xs tabular-nums",
              tally.failed ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {tally.label}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function ChapterMark({
  chapter,
  number,
}: {
  chapter: RecordingChapter;
  number: number;
}) {
  const slot = "flex h-5 w-4 shrink-0 items-center justify-center";
  switch (chapter.result) {
    case "passed":
      return (
        <span role="img" aria-label="Passed" className={cn(slot, "text-success")}>
          <IconCheck size={14} />
        </span>
      );
    case "failed":
      return (
        <span role="img" aria-label="Failed" className={cn(slot, "text-destructive")}>
          <IconX size={14} />
        </span>
      );
    case undefined:
      return (
        <span className={cn(slot, "text-xs tabular-nums text-muted-foreground")}>
          {number}
        </span>
      );
  }
}
