import { useRef } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { IconPlayerPlayFilled } from "@tabler/icons-react";
import {
  RUN_VIDEO_FPS,
  runVideoLength,
  type RunVideoScene,
} from "@eva/shared/automationRunVideo";
import { RunVideoComposition } from "./RunVideoComposition";

export function RunVideoPlayer({ scenes }: { scenes: RunVideoScene[] }) {
  const player = useRef<PlayerRef>(null);

  const pauseWhenHidden = (frame: HTMLDivElement | null) => {
    if (!frame) return;
    const observer = new ResizeObserver(() => {
      if (frame.offsetWidth === 0) player.current?.pause();
    });
    observer.observe(frame);
    return () => observer.disconnect();
  };

  return (
    <div ref={pauseWhenHidden}>
      <Player
        ref={player}
        component={RunVideoComposition}
        inputProps={{ scenes }}
        durationInFrames={runVideoLength(scenes)}
        fps={RUN_VIDEO_FPS}
        compositionWidth={1280}
        compositionHeight={720}
        style={{ width: "100%" }}
        controls
        showPosterWhenUnplayed
        renderPoster={() => (
          <div className="flex h-full w-full cursor-pointer items-center justify-end pr-[7.5%]">
            <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <IconPlayerPlayFilled size={24} />
            </span>
          </div>
        )}
      />
    </div>
  );
}
