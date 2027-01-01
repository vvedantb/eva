import { useRef, useState, type SyntheticEvent } from "react";
import { formatPlayerTime, type RecordingItem } from "@eva/shared";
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
};

function readPlayback(video: HTMLVideoElement): Playback {
  return {
    status: video.ended ? "ended" : video.paused ? "paused" : "playing",
    time: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : 0,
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
  });
  const sync = (event: SyntheticEvent<HTMLVideoElement>) =>
    setPlayback(readPlayback(event.currentTarget));

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  };
  const seek = (time: number) => {
    if (videoRef.current) videoRef.current.currentTime = time;
  };

  const { label, Icon } = TOGGLE[playback.status];

  return (
    <div className="flex min-h-0 flex-col md:flex-row">
      <div className="min-w-0 flex-1 px-2 pb-2">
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
          className="max-h-[50dvh] w-full rounded-control bg-surface-secondary object-contain md:max-h-[72dvh]"
        />
        <div className="flex items-center gap-2 pt-2">
          <Button variant="ghost" size="icon-sm" aria-label={label} onClick={toggle}>
            <Icon size={16} />
          </Button>
          <span className="w-9 text-xs tabular-nums text-muted-foreground">
            {formatPlayerTime(playback.time)}
          </span>
          <RecordingTimeline
            chapters={recording.chapters}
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
        chapters={recording.chapters}
        time={playback.time}
        onSeek={seek}
      />
    </div>
  );
}
