import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = path.join(
  ROOT,
  "apps/web/src/routes/_repo/$owner/$repo/automations/_components/run-video-music.mp3",
);

const RATE = 44100;
const BPM = 90;
const BARS = 10;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const samples = new Float32Array(Math.ceil(BARS * BAR * RATE));

const CHORDS = [
  [41, 57, 60, 64, 67],
  [40, 55, 59, 62, 67],
  [38, 53, 57, 60, 64],
  [43, 53, 57, 59, 64],
];

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

let seed = 7;
function noise() {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
}

function play(start, seconds, voice) {
  const from = Math.round(start * RATE);
  const to = Math.min(samples.length, from + Math.round(seconds * RATE));
  for (let i = from; i < to; i++) samples[i] += voice((i - from) / RATE);
}

function tone(start, seconds, midi, gain, attack, decay, harmonic) {
  const w = 2 * Math.PI * hz(midi);
  play(start, seconds, (t) => {
    const release = Math.min(1, (seconds - t) / 0.08);
    const envelope = Math.min(1, t / attack) * Math.exp(-t / decay) * release;
    return gain * envelope * (Math.sin(w * t) + harmonic * Math.sin(2 * w * t));
  });
}

function kick(start) {
  play(start, 0.3, (t) => {
    const phase = 2 * Math.PI * (48 * t + 3.2 * (1 - Math.exp(-t * 28)));
    return 0.42 * Math.exp(-t * 13) * Math.sin(phase);
  });
}

function hat(start, gain) {
  let previous = 0;
  play(start, 0.06, (t) => {
    const next = noise();
    const bright = next - previous;
    previous = next;
    return gain * Math.exp(-t * 75) * bright;
  });
}

for (let bar = 0; bar < BARS; bar++) {
  const at = bar * BAR;
  const [root, ...chord] = CHORDS[bar % CHORDS.length];
  chord.forEach((midi, i) => tone(at + i * 0.018, BAR, midi, 0.075, 0.03, 1.7, 0.22));
  tone(at, BEAT * 1.8, root, 0.24, 0.012, 0.9, 0.12);
  tone(at + BEAT * 2.5, BEAT * 1.4, root, 0.18, 0.012, 0.7, 0.12);
  [0, 2, 1, 3, 2, 1].forEach((note, i) =>
    tone(at + BEAT * (1 + i * 0.5), 0.7, chord[note] + 12, 0.055, 0.006, 0.28, 0.35),
  );
  if (bar === 0) continue;
  kick(at);
  kick(at + BEAT * 2);
  for (let i = 0; i < 8; i++) hat(at + i * BEAT * 0.5, i % 2 === 0 ? 0.025 : 0.045);
}

const encoded = spawnSync(
  "ffmpeg",
  [
    "-y", "-loglevel", "error",
    "-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", "pipe:0",
    "-af", "lowpass=f=6500,aecho=0.8:0.5:55|90:0.18|0.12,loudnorm=I=-18:TP=-2",
    "-ar", String(RATE), "-ac", "1", "-b:a", "80k", OUTPUT,
  ],
  { input: Buffer.from(samples.buffer), stdio: ["pipe", "inherit", "inherit"] },
);
process.exit(encoded.status ?? 1);
