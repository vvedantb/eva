/**
 * The Remotion project Eva writes into the sandbox before the video agent
 * starts. The agent fills in `story.json` and records the clips; `make.mjs`
 * does the rest. Kept free of backticks so each file stays a plain raw string.
 */
export const VIDEO_KIT_DIR = "/tmp/run-video";
export const VIDEO_OUTPUT_PATH = `${VIDEO_KIT_DIR}/out/video.mp4`;

const PACKAGE_JSON = String.raw`{
  "name": "run-video",
  "private": true,
  "type": "module",
  "dependencies": {
    "@remotion/cli": "4.0.550",
    "react": "19.2.3",
    "react-dom": "19.2.3",
    "remotion": "4.0.550"
  }
}
`;

const STORY_JSON = String.raw`{
  "theme": { "background": "#0b0c0f", "foreground": "#fbfcfd", "muted": "#9ca3af", "accent": "#818cf8" },
  "scenes": [
    { "kind": "title", "title": "What's new this week", "text": "21 December 2026", "seconds": 3 },
    { "kind": "demo", "title": "Name of the feature", "text": "What the viewer can now do", "clip": "clips/feature.mp4", "seconds": 8 },
    { "kind": "list", "title": "Also new", "items": ["First change", "Second change", "Third change"], "seconds": 5 },
    { "kind": "outro", "title": "Try it today", "text": "", "seconds": 3 }
  ]
}
`;

const TIMELINE = String.raw`export const FPS = 30;
export const BEAT_FRAMES = 20;

export function sceneFrames(scene) {
  return Math.max(2, Math.round((scene.seconds * FPS) / BEAT_FRAMES)) * BEAT_FRAMES;
}

export function totalFrames(story) {
  return story.scenes.reduce((total, scene) => total + sceneFrames(scene), 0);
}
`;

const MUSIC = String.raw`import { writeFileSync } from "node:fs";
import { BEAT_FRAMES, FPS, sceneFrames, totalFrames } from "./timeline.mjs";

const RATE = 44100;
const BEAT = BEAT_FRAMES / FPS;
const BAR = BEAT * 4;
const CHORDS = [
  [41, 57, 60, 64, 67],
  [40, 55, 59, 62, 67],
  [38, 53, 57, 60, 64],
  [43, 53, 57, 59, 64],
];

export function writeMusic(story, path) {
  const seconds = totalFrames(story) / FPS;
  const out = new Float32Array(Math.ceil(seconds * RATE));

  const play = (start, length, voice) => {
    const from = Math.round(start * RATE);
    const to = Math.min(out.length, from + Math.round(length * RATE));
    for (let i = from; i < to; i++) out[i] += voice((i - from) / RATE);
  };
  const tone = (start, length, midi, gain, attack, decay, harmonic) => {
    const w = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12);
    play(start, length, (t) => {
      const envelope = Math.min(1, t / attack) * Math.exp(-t / decay) * Math.min(1, (length - t) / 0.08);
      return gain * envelope * (Math.sin(w * t) + harmonic * Math.sin(2 * w * t));
    });
  };
  const kick = (start) =>
    play(start, 0.3, (t) => 0.4 * Math.exp(-t * 13) * Math.sin(2 * Math.PI * (48 * t + 3.2 * (1 - Math.exp(-t * 28)))));
  let seed = 7;
  const brush = (start, gain) => {
    let last = 0;
    play(start, 0.06, (t) => {
      seed = (seed * 16807) % 2147483647;
      last += 0.45 * ((seed / 2147483647) * 2 - 1 - last);
      return gain * Math.exp(-t * 70) * last;
    });
  };

  for (let bar = 0; bar * BAR < seconds; bar++) {
    const at = bar * BAR;
    const [root, ...chord] = CHORDS[bar % CHORDS.length];
    chord.forEach((midi, i) => tone(at + i * 0.018, BAR, midi, 0.07, 0.03, 1.7, 0.22));
    tone(at, BEAT * 1.8, root, 0.22, 0.012, 0.9, 0.12);
    tone(at + BEAT * 2.5, BEAT * 1.4, root, 0.16, 0.012, 0.7, 0.12);
    [0, 2, 1, 3, 2, 1].forEach((note, i) =>
      tone(at + BEAT * (1 + i * 0.5), 0.7, chord[note] + 12, 0.045, 0.006, 0.28, 0.35),
    );
    if (bar === 0) continue;
    kick(at);
    kick(at + BEAT * 2);
    for (let i = 0; i < 8; i++) brush(at + i * BEAT * 0.5, i % 2 === 0 ? 0.05 : 0.09);
  }

  let cut = 0;
  for (const scene of story.scenes.slice(0, -1)) {
    cut += sceneFrames(scene) / FPS;
    const chord = CHORDS[Math.floor(cut / BAR + 1e-6) % CHORDS.length].slice(1);
    chord.forEach((midi) => tone(cut, 1.6, midi + 12, 0.05, 0.05, 0.8, 0.15));
  }

  const fade = 1.8 * RATE;
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] *= Math.min(1, (out.length - i) / fade);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const wav = Buffer.alloc(44 + out.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + out.length * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(out.length * 2, 40);
  for (let i = 0; i < out.length; i++) wav.writeInt16LE(Math.round((out[i] / peak) * 0.6 * 32767), 44 + i * 2);
  writeFileSync(path, wav);
}
`;

const MAKE = String.raw`import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { writeMusic } from "./music.mjs";
import { FPS, sceneFrames } from "./timeline.mjs";

const story = JSON.parse(readFileSync("src/story.json", "utf8"));
const problems = [];
const run = (command, args) => spawnSync(command, args, { encoding: "utf8" });

for (const scene of story.scenes) {
  if (scene.kind !== "demo") continue;
  const path = "public/" + scene.clip;
  if (!existsSync(path)) {
    problems.push(path + " does not exist");
    continue;
  }
  const probe = run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]);
  const length = Number(probe.stdout);
  const needed = sceneFrames(scene) / FPS;
  if (!(length > 0)) problems.push(path + " is not a readable video");
  else if (length < needed - 0.1)
    problems.push(path + " lasts " + length.toFixed(1) + "s but its scene lasts " + needed.toFixed(1) + "s");
}
if (problems.length > 0) {
  console.error("Fix these first:\n- " + problems.join("\n- "));
  process.exit(1);
}

mkdirSync("out", { recursive: true });
mkdirSync("public", { recursive: true });
writeMusic(story, "public/music.wav");

const chrome = ["/usr/bin/google-chrome", "/usr/bin/chromium"].find((path) => existsSync(path));
const render = spawnSync(
  "npx",
  [
    "remotion", "render", "src/index.jsx", "Video", "out/video.mp4",
    "--codec=h264", "--crf=20", "--log=error",
    ...(chrome ? ["--browser-executable=" + chrome, "--chrome-mode=chrome-for-testing"] : []),
  ],
  { stdio: "inherit" },
);
if (render.status !== 0) process.exit(render.status ?? 1);

let start = 0;
const frames = story.scenes.flatMap((scene) => {
  const length = sceneFrames(scene);
  const picks = scene.kind === "demo" ? [0.2, 0.5, 0.85] : [0.8];
  const at = picks.map((part) => Math.floor(start + length * part));
  start += length;
  return at;
});
const select = frames.map((frame) => "eq(n," + frame + ")").join("+");
run("ffmpeg", [
  "-y", "-loglevel", "error", "-i", "out/video.mp4",
  "-vf", "select='" + select + "',scale=960:-1,tile=2x" + Math.ceil(frames.length / 2),
  "-frames:v", "1", "-fps_mode", "vfr", "out/sheet.png",
]);
console.log("out/video.mp4 lasts " + (start / FPS).toFixed(1) + "s. Check out/sheet.png.");
`;

const INDEX = String.raw`import { cancelRender, Composition, continueRender, delayRender, registerRoot, staticFile } from "remotion";
import { FPS, totalFrames } from "../timeline.mjs";
import story from "./story.json";
import { Video } from "./Video.jsx";

if (story.font) {
  const waiting = delayRender("Loading the font");
  new FontFace("Brand", "url(" + staticFile(story.font) + ")", { weight: "100 900" }).load().then((face) => {
    document.fonts.add(face);
    continueRender(waiting);
  }).catch(cancelRender);
}

registerRoot(() => (
  <Composition
    id="Video"
    component={Video}
    durationInFrames={totalFrames(story)}
    fps={FPS}
    width={1920}
    height={1080}
    defaultProps={{ story }}
  />
));
`;

const VIDEO = String.raw`import {
  AbsoluteFill,
  Html5Audio,
  Img,
  OffthreadVideo,
  Series,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BEAT_FRAMES, sceneFrames } from "../timeline.mjs";

const FONT = "Brand, Inter, 'Helvetica Neue', Arial, sans-serif";

export function Video({ story }) {
  const { theme, logo, scenes } = story;
  return (
    <AbsoluteFill style={{ background: theme.background, color: theme.foreground, fontFamily: FONT }}>
      <Glow accent={theme.accent} />
      <Series>
        {scenes.map((scene, index) => (
          <Series.Sequence key={index} durationInFrames={sceneFrames(scene)}>
            <Scene scene={scene} theme={theme} logo={logo} />
          </Series.Sequence>
        ))}
      </Series>
      <Html5Audio src={staticFile("music.wav")} />
    </AbsoluteFill>
  );
}

function Glow({ accent }) {
  const frame = useCurrentFrame();
  const beat = (frame % BEAT_FRAMES) / BEAT_FRAMES;
  const x = 82 + Math.sin(frame / 70) * 6;
  const y = 8 + Math.cos(frame / 90) * 6;
  return (
    <AbsoluteFill
      style={{
        opacity: 0.34 - beat * 0.08,
        background: "radial-gradient(circle at " + x + "% " + y + "%, " + accent + ", transparent 62%)",
      }}
    />
  );
}

function Scene({ scene, theme, logo }) {
  if (scene.kind === "demo") return <Demo scene={scene} theme={theme} />;
  if (scene.kind === "list") return <List scene={scene} theme={theme} />;
  // The opening title is there from frame 0, because players show that frame as the still.
  const start = scene.kind === "title" ? -1 : 0;
  return (
    <AbsoluteFill style={{ justifyContent: "center", padding: "0 150px" }}>
      {logo ? (
        <Enter beat={start}>
          <Img src={staticFile(logo)} style={{ height: 110, marginBottom: 44 }} />
        </Enter>
      ) : null}
      <Enter beat={start}>
        <div style={{ fontSize: 124, fontWeight: 600, letterSpacing: -3, lineHeight: 1.05 }}>{scene.title}</div>
      </Enter>
      {scene.text ? (
        <Enter beat={1}>
          <div style={{ fontSize: 48, color: theme.muted, marginTop: 34 }}>{scene.text}</div>
        </Enter>
      ) : null}
    </AbsoluteFill>
  );
}

function Demo({ scene, theme }) {
  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      <div style={{ width: 1500, marginTop: 40, height: 142 }}>
        <Enter beat={0}>
          <div style={{ fontSize: 60, fontWeight: 600, letterSpacing: -1.2, lineHeight: 1.15 }}>{scene.title}</div>
        </Enter>
        <Enter beat={0.5}>
          <div style={{ fontSize: 34, color: theme.muted, marginTop: 8 }}>{scene.text}</div>
        </Enter>
      </div>
      <Enter beat={0.25} rise={60}>
        <div
          style={{
            width: 1500,
            height: 844,
            borderRadius: 20,
            overflow: "hidden",
            boxShadow: "0 40px 120px rgba(0,0,0,0.45)",
          }}
        >
          <OffthreadVideo muted src={staticFile(scene.clip)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      </Enter>
    </AbsoluteFill>
  );
}

function List({ scene, theme }) {
  return (
    <AbsoluteFill style={{ justifyContent: "center", padding: "0 150px" }}>
      <Enter beat={0}>
        <div style={{ fontSize: 72, fontWeight: 600, letterSpacing: -1.5, marginBottom: 52 }}>{scene.title}</div>
      </Enter>
      {scene.items.map((item, index) => (
        <Enter key={index} beat={1 + index}>
          <div style={{ display: "flex", gap: 32, alignItems: "center", fontSize: 46, lineHeight: 1.3, marginBottom: 32 }}>
            <div style={{ width: 14, height: 14, borderRadius: 7, background: theme.accent, flexShrink: 0 }} />
            {item}
          </div>
        </Enter>
      ))}
    </AbsoluteFill>
  );
}

function Enter({ beat, rise = 36, children }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shown = spring({ frame: frame - beat * BEAT_FRAMES, fps, config: { damping: 200 }, durationInFrames: 14 });
  return <div style={{ opacity: shown, transform: "translateY(" + (1 - shown) * rise + "px)" }}>{children}</div>;
}
`;

export const VIDEO_KIT_FILES: Readonly<Record<string, string>> = {
  "package.json": PACKAGE_JSON,
  "timeline.mjs": TIMELINE,
  "music.mjs": MUSIC,
  "make.mjs": MAKE,
  "src/index.jsx": INDEX,
  "src/Video.jsx": VIDEO,
  "src/story.json": STORY_JSON,
};
