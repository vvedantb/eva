import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { formatPlayerTime, playbackRateAt, type RecordingItem } from "@eva/shared";
import { Button } from "@vvedantb/ui";
import {
  IconMaximize,
  IconPlayerPause,
  IconPlayerPlay,
  IconRotateClockwise,
} from "@vvedantb/ui/icons";
import { RecordingChapters } from "./RecordingChapters";
import { RecordingTimeline } from "./RecordingTimeline";

type Playback = {
  status: "paused" | "playing" | "ended";
  time: number;
  duration: number;
  rate: number;
};

function readPlayback(video: HTMLVideoElement): Playback {
  return {
    status: video.ended ? "ended" : video.paused ? "paused" : "playing",
    time: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : 0,
    rate: video.playbackRate,
  };
}

const TOGGLE = {
  paused: { label: "Play", Icon: IconPlayerPlay },
  playing: { label: "Pause", Icon: IconPlayerPause },
  ended: { label: "Play again", Icon: IconRotateClockwise },
};

export function RecordingPlayer({ recording }: { recording: RecordingItem }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playback, setPlayback] = useState<Playback>({
    status: "paused",
    time: 0,
    duration: 0,
    rate: 1,
  });
  const sync = (event: SyntheticEvent<HTMLVideoElement>) =>
    setPlayback(readPlayback(event.currentTarget));

  const { status } = playback;
  const { chapters } = recording;
  useEffect(() => {
    const video = videoRef.current;
    if (!video || status !== "playing") return;
    let frame = requestAnimationFrame(function keepRate() {
      const rate = playbackRateAt(chapters, video.currentTime);
      if (video.playbackRate !== rate) video.playbackRate = rate;
      frame = requestAnimationFrame(keepRate);
    });
    return () => cancelAnimationFrame(frame);
  }, [status, chapters]);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  };
  const seek = (time: number) => {
    if (videoRef.current) videoRef.current.currentTime = time;
  };

  const { label, Icon } = TOGGLE[status];

  return (
    <div className="flex min-h-0 flex-col md:flex-row">
      <div className="min-w-0 flex-1 px-2 pb-2">
        <div className="relative">
          <video
            ref={videoRef}
            src={recording.url}
            autoPlay
            playsInline
            onClick={toggle}
            onLoadedMetadata={sync}
            onPlay={sync}
            onPause={sync}
            onEnded={sync}
            onSeeking={sync}
            onTimeUpdate={sync}
            onRateChange={sync}
            className="block max-h-[50dvh] w-full rounded-control bg-surface-secondary object-contain md:max-h-[72dvh]"
          />
          {status === "playing" && playback.rate > 1 ? (
            <span className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-background/80 px-2.5 py-1 text-xs tabular-nums text-foreground ring-1 ring-foreground/20">
              {playback.rate}x
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2 pt-2">
          <Button variant="ghost" size="icon-sm" aria-label={label} onClick={toggle}>
            <Icon size={16} />
          </Button>
          <span className="w-9 text-xs tabular-nums text-muted-foreground">
            {formatPlayerTime(playback.time)}
          </span>
          <RecordingTimeline
            chapters={chapters}
            duration={playback.duration}
            time={playback.time}
            onSeek={seek}
          />
          <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">
            {formatPlayerTime(playback.duration)}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Full screen"
            onClick={() => void videoRef.current?.requestFullscreen()}
          >
            <IconMaximize size={16} />
          </Button>
        </div>
      </div>
      <RecordingChapters
        chapters={chapters}
        time={playback.time}
        onSeek={seek}
      />
    </div>
  );
}
