import {
  activeChapterIndex,
  chapterTally,
  formatPlayerTime,
  playbackRateAt,
  timelineSegments,
  type RecordingChapter,
  type RecordingItem,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCheck, IconMaximize, IconPlayerPause, IconPlayerPlay, IconX } from "@vvedantb/native-ui/icons";
import { IconButton, Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, Text } from "@vvedantb/native-ui/primitives";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useRef, useState, type ComponentRef } from "react";
import { Pressable, View } from "react-native";
import { textColor, useScheme } from "@/ui/theme";

const SKIP_SECONDS = 5;

export function ChapteredRecording({ recording }: { recording: RecordingItem }) {
  const [open, setOpen] = useState(false);
  const title = recording.caption ?? "Recording";
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Play ${title}`}
        onPress={() => setOpen(true)}
        className="w-full items-center justify-center bg-black active:opacity-80"
        style={{ aspectRatio: 16 / 9, borderRadius: 12 }}
      >
        <View className="h-14 w-14 items-center justify-center rounded-full bg-white/20">
          <IconPlayerPlay active size={24} color="#ffffff" />
        </View>
      </Pressable>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-3 px-4">
          <SheetHeader>
            <SheetTitle numberOfLines={1}>{title}</SheetTitle>
          </SheetHeader>
          <RecordingPlayer recording={recording} />
        </SheetContent>
      </Sheet>
    </>
  );
}

function RecordingPlayer({ recording }: { recording: RecordingItem }) {
  const view = useRef<ComponentRef<typeof VideoView>>(null);
  const player = useVideoPlayer(recording.url, (created) => {
    created.timeUpdateEventInterval = 0.1;
    created.addListener("timeUpdate", ({ currentTime: time }) => {
      const rate = playbackRateAt(recording.chapters, time);
      if (created.playbackRate !== rate) created.playbackRate = rate;
    });
    created.play();
  });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  const { playbackRate } = useEvent(player, "playbackRateChange", { playbackRate: player.playbackRate });
  useEvent(player, "timeUpdate");
  const { currentTime, duration } = player;

  const toggle = () => {
    if (isPlaying) player.pause();
    else if (duration > 0 && currentTime >= duration - 0.1) player.replay();
    else player.play();
  };
  const seek = (time: number) => {
    player.seekBy(Math.min(Math.max(time, 0), duration) - player.currentTime);
  };

  return (
    <>
      <View>
        <VideoView
          ref={view}
          player={player}
          nativeControls={false}
          contentFit="contain"
          fullscreenOptions={{ enable: true }}
          style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: "#000000" }}
        />
        {isPlaying && playbackRate > 1 ? (
          <View pointerEvents="none" className="absolute left-0 right-0 top-3 items-center">
            <View className="rounded-full bg-black/60 px-2.5 py-1">
              <Text className="text-xs" style={{ color: "#ffffff" }}>{`${playbackRate}x`}</Text>
            </View>
          </View>
        ) : null}
      </View>
      <View className="flex-row items-center gap-3">
        <IconButton
          icon={isPlaying ? IconPlayerPause : IconPlayerPlay}
          label={isPlaying ? "Pause" : "Play"}
          size="sm"
          onPress={toggle}
        />
        <Timeline chapters={recording.chapters} duration={duration} time={currentTime} onSeek={seek} />
        <IconButton icon={IconMaximize} label="Full screen" size="sm" onPress={() => void view.current?.enterFullscreen()} />
      </View>
      <SheetBody>
        <Chapters chapters={recording.chapters} time={currentTime} onSeek={seek} />
      </SheetBody>
    </>
  );
}

function Timeline({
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
  const scheme = useScheme();
  const [width, setWidth] = useState(0);
  const muted = [textColor(scheme, "muted"), { fontVariant: ["tabular-nums" as const] }];
  return (
    <>
      <Text className="text-xs" style={muted}>
        {formatPlayerTime(time)}
      </Text>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel="Seek"
        accessibilityValue={{ text: `${formatPlayerTime(time)} of ${formatPlayerTime(duration)}` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) =>
          onSeek(time + (event.nativeEvent.actionName === "increment" ? SKIP_SECONDS : -SKIP_SECONDS))
        }
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onPress={(event) => {
          if (width > 0) onSeek((event.nativeEvent.locationX / width) * duration);
        }}
        className="h-11 min-w-0 flex-1 justify-center"
      >
        <View pointerEvents="none" className="flex-row" style={{ gap: 2 }}>
          {timelineSegments(chapters, duration, time).map((segment) => (
            <View
              key={segment.start}
              className="h-1 overflow-hidden rounded-full"
              style={{ flexGrow: segment.seconds, flexBasis: 0, backgroundColor: EVA_THEME[scheme].border }}
            >
              <View
                className="h-full"
                style={{ width: `${segment.played * 100}%`, backgroundColor: EVA_THEME[scheme].foreground }}
              />
            </View>
          ))}
        </View>
      </Pressable>
      <Text className="text-xs" style={muted}>
        {formatPlayerTime(duration)}
      </Text>
    </>
  );
}

function Chapters({
  chapters,
  time,
  onSeek,
}: {
  chapters: RecordingChapter[];
  time: number;
  onSeek: (time: number) => void;
}) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const active = activeChapterIndex(chapters, time);
  const tally = chapterTally(chapters);
  return (
    <View>
      {chapters.map((chapter, index) => (
        <Pressable
          key={index}
          accessibilityRole="button"
          accessibilityState={{ selected: index === active }}
          accessibilityLabel={[chapter.title, chapter.result, formatPlayerTime(chapter.at)].filter(Boolean).join(", ")}
          onPress={() => onSeek(chapter.at)}
          className="min-h-11 flex-row items-center gap-3 px-3 py-2 active:opacity-70"
          style={{ borderRadius: 12, backgroundColor: index === active ? theme.secondary : undefined }}
        >
          <View className="w-5 items-center">
            <ChapterMark chapter={chapter} number={index + 1} />
          </View>
          <Text className="min-w-0 flex-1 text-sm" style={textColor(scheme)}>
            {chapter.title}
          </Text>
          <Text className="text-xs" style={[textColor(scheme, "muted"), { fontVariant: ["tabular-nums"] }]}>
            {formatPlayerTime(chapter.at)}
          </Text>
        </Pressable>
      ))}
      {tally ? (
        <Text
          className="px-3 pt-2 text-xs"
          style={tally.failed ? { color: theme.destructive } : textColor(scheme, "muted")}
        >
          {tally.label}
        </Text>
      ) : null}
    </View>
  );
}

function ChapterMark({ chapter, number }: { chapter: RecordingChapter; number: number }) {
  const scheme = useScheme();
  switch (chapter.result) {
    case "passed":
      return <IconCheck size={16} color={EVA_THEME[scheme].success} />;
    case "failed":
      return <IconX size={16} color={EVA_THEME[scheme].destructive} />;
    case undefined:
      return (
        <Text className="text-xs" style={textColor(scheme, "muted")}>
          {number}
        </Text>
      );
  }
}
