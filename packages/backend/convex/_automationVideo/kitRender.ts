/** Puts the scenes on the beat, writes the sound and renders the video. */
export const PACKAGE = String.raw`{
  "name": "run-video",
  "private": true,
  "type": "module",
  "dependencies": {
    "@remotion/bundler": "4.0.550",
    "@remotion/renderer": "4.0.550",
    "react": "19.2.3",
    "react-dom": "19.2.3",
    "remotion": "4.0.550"
  }
}
`;

export const TIMELINE = String.raw`export const FPS = 60;
export const BEAT = 40;
export const HEADLINE = BEAT * 2;
export const OVERLAP = 16;
const FINAL_HOLD_SECONDS = 0.4;

/** The real pointer and the drawn one both follow this during a drag, so the card stays under the cursor. */
export const dragEase = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

const toBeats = (seconds) => Math.max(2, Math.ceil((seconds * FPS) / BEAT - 0.05)) * BEAT;

/** Puts every scene on the beat. A demo lasts as long as its film. */
export function resolveStory(story, readFilm) {
  let from = 0;
  const scenes = story.scenes.map((scene) => {
    const film = scene.kind === "demo" ? readFilm(scene.clip) : undefined;
    const frames = film ? HEADLINE + toBeats(film.seconds + FINAL_HOLD_SECONDS) : toBeats(scene.seconds);
    const placed = { ...scene, film, from, frames };
    from += frames;
    return placed;
  });
  return { ...story, scenes, frames: from };
}
`;

export const MUSIC = String.raw`import { writeFileSync } from "node:fs";
import { BEAT as BEAT_FRAMES, FPS, HEADLINE } from "./timeline.mjs";

const RATE = 44100;
const BEAT = BEAT_FRAMES / FPS;
const BAR = BEAT * 4;
const CHORDS = [
  [41, 57, 60, 64, 67],
  [40, 55, 59, 62, 67],
  [38, 53, 57, 60, 64],
  [43, 53, 57, 59, 64],
];

/** Music and sound effects for a resolved story. The drums play under the demos and rest under the cards. */
export function writeSound(story, path) {
  const seconds = story.frames / FPS;
  const length = Math.ceil(seconds * RATE);
  const bus = () => [new Float32Array(length), new Float32Array(length)];
  const warm = bus();
  const dry = bus();
  const send = new Float32Array(length);

  const play = (target, start, span, pan, wet, voice) => {
    const from = Math.max(0, Math.round(start * RATE));
    const to = Math.min(length, from + Math.round(span * RATE));
    const left = Math.cos(((pan + 1) * Math.PI) / 4);
    const right = Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = from; i < to; i++) {
      const sample = voice((i - from) / RATE);
      target[0][i] += sample * left;
      target[1][i] += sample * right;
      send[i] += sample * wet;
    }
  };
  const tone = (target, start, span, midi, { gain, attack, decay, harmonic, pan = 0, wet = 0.3 }) => {
    const w = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12);
    play(target, start, span, pan, wet, (t) => {
      const envelope = Math.min(1, t / attack) * Math.exp(-t / decay) * Math.min(1, (span - t) / 0.08);
      const drift = 1 + 0.0009 * Math.sin(2 * Math.PI * 0.7 * t + pan * 3);
      return gain * envelope * (Math.sin(w * drift * t) + harmonic * Math.sin(2 * w * t));
    });
  };
  let seed = 7;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  const hiss = (start, span, pan, wet, brightness, envelope) => {
    let low = 0;
    let lower = 0;
    play(dry, start, span, pan, wet, (t) => {
      const cut = brightness(t / span);
      low += cut * (noise() - low);
      lower += cut * 0.25 * (low - lower);
      return envelope(t) * (low - lower);
    });
  };

  const cuts = story.scenes.slice(1).map((scene) => scene.from / FPS);
  const isDemoAt = (time) => story.scenes.some((scene) => scene.kind !== "title" && scene.kind !== "outro" && time >= scene.from / FPS - 0.01 && time < (scene.from + scene.frames) / FPS - 0.01);

  const kicks = [];
  for (let beat = 0; beat * BEAT < seconds; beat++) {
    const at = beat * BEAT;
    const inBar = beat % 4;
    const [root, ...chord] = CHORDS[Math.floor(beat / 4) % CHORDS.length];
    if (inBar === 0) {
      chord.forEach((midi, i) =>
        tone(warm, at + i * 0.02, BAR + 0.3, midi, { gain: 0.07, attack: 0.05, decay: 2.2, harmonic: 0.2, pan: (i - 1.5) * 0.45, wet: 0.5 }),
      );
      tone(warm, at, BEAT * 1.9, root, { gain: 0.24, attack: 0.012, decay: 1, harmonic: 0.12, wet: 0.02 });
      tone(warm, at + BEAT * 2.5, BEAT * 1.4, root, { gain: 0.17, attack: 0.012, decay: 0.7, harmonic: 0.12, wet: 0.02 });
      [0, 2, 1, 3, 2, 1].forEach((note, i) =>
        tone(warm, at + BEAT * (1 + i * 0.5), 0.8, chord[note] + 12, { gain: 0.045, attack: 0.005, decay: 0.3, harmonic: 0.35, pan: i % 2 ? 0.55 : -0.55, wet: 0.75 }),
      );
    }
    if (!isDemoAt(at)) continue;
    if (inBar === 0 || inBar === 2) {
      kicks.push(at);
      play(dry, at, 0.32, 0, 0.02, (t) => 0.42 * Math.exp(-t * 12) * Math.sin(2 * Math.PI * (47 * t + 3.4 * (1 - Math.exp(-t * 28)))));
    } else {
      hiss(at, 0.16, 0.08, 0.35, () => 0.5, (t) => 0.13 * Math.exp(-t * 30));
    }
    for (const half of [0, 0.5]) hiss(at + half * BEAT, 0.05, half ? 0.3 : -0.3, 0.1, () => 0.9, (t) => (half ? 0.045 : 0.028) * Math.exp(-t * 85));
  }

  for (const cut of cuts) {
    hiss(cut - 0.42, 0.75, 0, 0.5, (p) => 0.04 + 0.4 * Math.sin(Math.PI * p) ** 2, (t) => 0.15 * Math.sin(Math.PI * Math.min(1, t / 0.75)) ** 3);
    play(dry, cut, 0.9, 0, 0.1, (t) => 0.2 * Math.exp(-t * 5) * Math.sin(2 * Math.PI * (38 * t + 1.6 * (1 - Math.exp(-t * 14)))));
    const chord = CHORDS[Math.floor(cut / BAR + 1e-6) % CHORDS.length].slice(1);
    chord.forEach((midi, i) => tone(warm, cut, 1.8, midi + 12, { gain: 0.045, attack: 0.04, decay: 0.9, harmonic: 0.15, pan: (i - 1.5) * 0.5, wet: 0.9 }));
  }

  for (const scene of story.scenes) {
    if (!scene.film) continue;
    const base = (scene.from + HEADLINE) / FPS;
    for (const event of scene.film.events) {
      if (event.kind === "click") {
        for (const [offset, gain] of [[0, 0.2], [0.075, 0.11]]) {
          play(dry, base + event.at + offset, 0.03, 0, 0.12, (t) => gain * Math.exp(-t * 240) * (Math.sin(2 * Math.PI * 2300 * t) + 0.6 * noise()));
        }
      }
      if (event.kind === "type") {
        event.keys.forEach((at, i) => hiss(base + at, 0.03, i % 2 ? 0.15 : -0.15, 0.08, () => 0.55, (t) => 0.07 * Math.exp(-t * 170)));
      }
    }
  }

  const room = [reverb(send, 0), reverb(send, 23)];
  const duck = new Float32Array(length).fill(1);
  for (const kick of kicks) {
    const from = Math.round(kick * RATE);
    for (let i = from; i < Math.min(length, from + 0.35 * RATE); i++) duck[i] = 0.62 + 0.38 * Math.min(1, (i - from) / (0.32 * RATE));
  }

  const mix = [0, 1].map((side) => Float32Array.from(warm[side], (sample, i) => (sample + room[side][i] * 0.32) * duck[i] + dry[side][i]));
  const fade = 2 * RATE;
  let peak = 0;
  for (const channel of mix) {
    for (let i = 0; i < length; i++) {
      channel[i] = Math.tanh(channel[i] * 1.25) * Math.min(1, (length - i) / fade) * Math.min(1, i / 400);
      peak = Math.max(peak, Math.abs(channel[i]));
    }
  }
  writeWav(path, mix, 0.8 / peak);
}

function reverb(input, spread) {
  const out = new Float32Array(input.length);
  for (const size of [1557, 1617, 1491, 1422, 1277, 1356]) {
    const line = new Float32Array(size + spread);
    let damp = 0;
    for (let i = 0, at = 0; i < input.length; i++, at = (at + 1) % line.length) {
      damp += 0.6 * (line[at] - damp);
      out[i] += line[at] / 3;
      line[at] = input[i] + damp * 0.83;
    }
  }
  for (const size of [225, 556, 441]) {
    const line = new Float32Array(size + spread);
    for (let i = 0, at = 0; i < out.length; i++, at = (at + 1) % line.length) {
      const held = line[at];
      line[at] = out[i] + held * 0.5;
      out[i] = held - out[i] * 0.5;
    }
  }
  return out;
}

function writeWav(path, channels, gain) {
  const length = channels[0].length;
  const wav = Buffer.alloc(44 + length * 4);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + length * 4, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(length * 4, 40);
  for (let i = 0; i < length; i++) {
    wav.writeInt16LE(Math.round(channels[0][i] * gain * 32767), 44 + i * 4);
    wav.writeInt16LE(Math.round(channels[1][i] * gain * 32767), 46 + i * 4);
  }
  writeFileSync(path, wav);
}
`;

export const MAKE = String.raw`import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { writeSound } from "./music.mjs";
import { FPS, HEADLINE, resolveStory } from "./timeline.mjs";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

const draft = readJson("src/story.json");
const missing = draft.scenes.filter((scene) => scene.kind === "demo" && !existsSync("public/clips/" + scene.clip + ".json"));
if (missing.length > 0) {
  console.error("Film these first with film.mjs: " + missing.map((scene) => scene.clip).join(", "));
  process.exit(1);
}
const story = resolveStory(draft, (clip) => readJson("public/clips/" + clip + ".json"));

mkdirSync("out", { recursive: true });
writeFileSync("src/resolved.json", JSON.stringify(story));
writeSound(story, "public/music.wav");

const frames = story.scenes.flatMap((scene) => {
  if (!scene.film) return [scene.from + Math.floor(scene.frames * 0.7)];
  const actions = scene.film.events.filter((event) => event.kind === "click" || event.kind === "type" || event.held);
  const shownAt = (event) => (event.held ? (event.at + event.arrive) / 2 : (event.until ?? event.at) + 0.12);
  const moments = actions.map((event) => scene.from + HEADLINE + Math.round(shownAt(event) * FPS));
  return [scene.from + 45, ...moments, scene.from + scene.frames - 20];
});

const chrome = ["/usr/bin/google-chrome", "/usr/bin/chromium"].find((path) => existsSync(path)) ?? null;
const chromeMode = chrome ? "chrome-for-testing" : "headless-shell";
const settings = { browserExecutable: chrome, chromeMode, logLevel: "error" };
const serveUrl = await bundle({ entryPoint: resolve("src/index.jsx") });
const composition = await selectComposition({ serveUrl, id: "Video", ...settings });
const poster = await selectComposition({ serveUrl, id: "Poster", ...settings });
await renderStill({ serveUrl, composition: poster, output: "out/poster.jpeg", imageFormat: "jpeg", jpegQuality: 88, scale: 2 / 3, ...settings });

const writeSheet = (input, filter) => {
  const layout = filter + "scale=800:-1,tile=3x" + Math.ceil(frames.length / 3);
  const made = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", input, "-vf", layout, "-frames:v", "1", "-fps_mode", "vfr", "out/sheet.png"], { encoding: "utf8" });
  if (made.status !== 0) throw new Error(made.stderr);
};

if (process.argv.includes("--check")) {
  rmSync("out/check", { recursive: true, force: true });
  mkdirSync("out/check");
  const puppeteerInstance = await openBrowser("chrome", { browserExecutable: chrome, chromeMode });
  for (const [index, frame] of frames.entries()) {
    const output = "out/check/" + String(index).padStart(3, "0") + ".jpeg";
    await renderStill({ serveUrl, composition, frame, output, imageFormat: "jpeg", puppeteerInstance, ...settings });
  }
  await puppeteerInstance.close({ silent: true });
  writeSheet("out/check/%03d.jpeg", "");
  console.log("The video will last " + (story.frames / FPS).toFixed(1) + "s. Look at out/sheet.png.");
} else {
  let logged = 0;
  await renderMedia({
    serveUrl,
    composition,
    codec: "h264",
    crf: 18,
    jpegQuality: 95,
    audioBitrate: "256k",
    concurrency: "75%",
    outputLocation: "out/video.mp4",
    onProgress: ({ progress }) => {
      if (progress < logged + 0.1) return;
      logged = progress;
      console.log(Math.round(progress * 100) + "%");
    },
    ...settings,
  });
  writeSheet("out/video.mp4", "select='" + frames.map((frame) => "eq(n," + frame + ")").join("+") + "',");
  console.log("out/video.mp4 lasts " + (story.frames / FPS).toFixed(1) + "s. Look at out/sheet.png.");
}
`;
