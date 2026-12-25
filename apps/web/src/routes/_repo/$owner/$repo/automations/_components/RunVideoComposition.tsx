import type { ReactNode } from "react";
import {
  AbsoluteFill,
  Html5Audio,
  Series,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { cn } from "@vvedantb/ui";
import dayjs from "@eva/shared/dates";
import type { FindingSeverity } from "@eva/shared/automationFindings";
import {
  RUN_VIDEO_BEAT_FRAMES,
  type RunVideoScene,
} from "@eva/shared/automationRunVideo";
import { EVA_STAR_PATH, EVA_STAR_VIEWBOX } from "@/lib/utils/evaMark";
import musicUrl from "./run-video-music.mp3";

const MUSIC_VOLUME = 0.6;
const MUSIC_FADE_FRAMES = 45;

const SEVERITY_TEXT: Record<FindingSeverity, string> = {
  critical: "text-destructive",
  high: "text-destructive",
  medium: "text-warning",
  low: "text-muted-foreground",
};

export type RunVideoCompositionProps = { scenes: RunVideoScene[] };

export function RunVideoComposition({ scenes }: RunVideoCompositionProps) {
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill className="bg-surface-secondary text-foreground">
      <BeatGlow />
      <Series>
        {scenes.map((scene, index) => (
          <Series.Sequence key={index} durationInFrames={scene.durationInFrames}>
            <Scene scene={scene} />
          </Series.Sequence>
        ))}
      </Series>
      <Html5Audio
        src={musicUrl}
        volume={(frame) =>
          interpolate(
            frame,
            [durationInFrames - MUSIC_FADE_FRAMES, durationInFrames - 1],
            [MUSIC_VOLUME, 0],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          )
        }
      />
    </AbsoluteFill>
  );
}

function BeatGlow() {
  const frame = useCurrentFrame();
  const beat = (frame % RUN_VIDEO_BEAT_FRAMES) / RUN_VIDEO_BEAT_FRAMES;
  const drift = Math.sin(frame / 60) * 60;
  return (
    <AbsoluteFill
      style={{
        opacity: 0.32 - beat * 0.1,
        background: `radial-gradient(circle at calc(85% + ${drift}px) 10%, var(--accent), color-mix(in oklch, var(--accent) 35%, transparent) 30%, transparent 75%)`,
      }}
    />
  );
}

function Scene({ scene }: { scene: RunVideoScene }) {
  switch (scene.kind) {
    case "title":
      return (
        <SceneFrame paddingRight={260}>
          <p className="text-muted-foreground" style={{ fontSize: 30 }}>
            {dayjs(scene.startedAt).format("D MMMM YYYY")}
          </p>
          <h2
            className="line-clamp-2 font-medium"
            style={{ fontSize: 76, lineHeight: 1.1, marginTop: 16 }}
          >
            {scene.title}
          </h2>
          {scene.lead === null ? null : (
            <Enter beat={1}>
              <p style={{ fontSize: 38, lineHeight: 1.35, marginTop: 32 }}>
                {scene.lead}
              </p>
            </Enter>
          )}
        </SceneFrame>
      );
    case "highlights":
      return (
        <SceneFrame>
          {scene.heading === null ? null : (
            <Enter beat={0}>
              <h3
                className="line-clamp-1 font-medium text-primary"
                style={{ fontSize: 44, marginBottom: 36 }}
              >
                {scene.heading}
              </h3>
            </Enter>
          )}
          <div className="flex flex-col" style={{ gap: 30 }}>
            {scene.items.map((item, index) => (
              <Enter key={index} beat={index}>
                <p style={{ fontSize: 38, lineHeight: 1.3 }}>{item}</p>
              </Enter>
            ))}
          </div>
        </SceneFrame>
      );
    case "findings":
      return (
        <SceneFrame>
          <div className="flex flex-col" style={{ gap: 34 }}>
            {scene.items.map((item, index) => (
              <Enter key={index} beat={index}>
                <p
                  className={cn(
                    "font-medium capitalize",
                    SEVERITY_TEXT[item.severity],
                  )}
                  style={{ fontSize: 26 }}
                >
                  {item.severity}
                </p>
                <p
                  className="line-clamp-2"
                  style={{ fontSize: 40, lineHeight: 1.25 }}
                >
                  {item.title}
                </p>
              </Enter>
            ))}
          </div>
        </SceneFrame>
      );
    case "outro":
      return (
        <SceneFrame>
          <Enter beat={0}>
            <svg
              viewBox={EVA_STAR_VIEWBOX}
              width={88}
              height={88}
              className="text-primary"
              aria-hidden
            >
              <path d={EVA_STAR_PATH} fill="currentColor" />
            </svg>
            <h2
              className="font-medium"
              style={{ fontSize: 68, lineHeight: 1.1, marginTop: 28 }}
            >
              {scene.headline}
            </h2>
          </Enter>
          {scene.duration === null ? null : (
            <Enter beat={1}>
              <p
                className="text-muted-foreground"
                style={{ fontSize: 34, marginTop: 16 }}
              >
                Finished in {scene.duration}
              </p>
            </Enter>
          )}
        </SceneFrame>
      );
  }
}

function SceneFrame({
  paddingRight = 96,
  children,
}: {
  paddingRight?: number;
  children: ReactNode;
}) {
  return (
    <AbsoluteFill className="justify-center" style={{ paddingLeft: 96, paddingRight }}>
      {children}
    </AbsoluteFill>
  );
}

function Enter({ beat, children }: { beat: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = spring({
    frame: frame - beat * RUN_VIDEO_BEAT_FRAMES,
    fps,
    config: { damping: 200 },
    durationInFrames: 14,
  });
  return (
    <div
      style={{
        opacity: progress,
        transform: `translateY(${(1 - progress) * 28}px)`,
      }}
    >
      {children}
    </div>
  );
}
