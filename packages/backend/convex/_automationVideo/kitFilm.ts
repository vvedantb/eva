/** Films one feature from a shot list, and logs where and when each action happens. */
export const FILM = String.raw`import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { dragEase } from "./timeline.mjs";

const VIEW = { width: 1280, height: 720 };
const RECORDING_FPS = 30;
const SCROLL_SECONDS = 1.1;
const DRAG_SECONDS = 1.5;
const DRAG_WAIT = 0.4;
const DRAG_LAG = 0.25;
const MARKER = "run-video-marker";

const shotPath = process.argv[2];
if (!shotPath) throw new Error("Usage: node film.mjs shots/<name>.json");
const name = basename(shotPath, ".json");
const shot = JSON.parse(readFileSync(shotPath, "utf8"));
const raw = "/tmp/run-video-" + name + ".mp4";
const clip = "public/clips/" + name + ".mp4";

const sleep = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
const seconds = () => (performance.timeOrigin + performance.now()) / 1000;
const PAGE_SECONDS = "(performance.timeOrigin + performance.now()) / 1000";

function browser(...args) {
  const result = spawnSync("agent-browser", [...args.map(String), "--json"], { encoding: "utf8", timeout: 30000 });
  let reply;
  try {
    reply = JSON.parse(result.stdout);
  } catch {
    throw new Error("agent-browser " + args[0] + " gave no answer: " + result.stdout + result.stderr);
  }
  if (!reply.success) throw new Error("agent-browser " + args[0] + ": " + JSON.stringify(reply.error));
  return reply.data;
}
const evaluate = (source) => browser("eval", source).result;

function findBox(target) {
  if (target === "all") return { x: 0, y: 0, ...VIEW };
  return evaluate(
    "(() => { const target = " + JSON.stringify(target) + ";" +
      "const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };" +
      "const seen = (el) => { const b = box(el); return b.width > 0 && b.height > 0 && b.x + b.width / 2 > 0 && b.y + b.height / 2 > 0 && b.x + b.width / 2 < innerWidth && b.y + b.height / 2 < innerHeight && getComputedStyle(el).visibility !== 'hidden'; };" +
      "const label = (el) => [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.innerText].map((t) => (t || '').trim());" +
      "const all = target.startsWith('text=') ? [...document.querySelectorAll('body *')].filter((el) => label(el).includes(target.slice(5))) : [...document.querySelectorAll(target)];" +
      "const hits = all.filter(seen); const el = target.startsWith('text=') ? hits.at(-1) : hits[0];" +
      "return el ? box(el) : null; })()",
  );
}
function locate(target) {
  const box = findBox(target);
  if (!box) throw new Error("Nothing on screen matches " + target + ". Scroll to it first, or fix the target.");
  return box;
}

/** Both marker calls return the time in the page, because a command returns up to 0.3s after the page changed. */
function showMarker() {
  return evaluate(
    "(() => { const m = document.createElement('div'); m.id = '" + MARKER + "'; m.popover = 'manual'; m.ariaHidden = 'true';" +
      "m.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;border:0;padding:0;background:#f0f;pointer-events:none';" +
      "document.body.append(m); m.showPopover(); return " + PAGE_SECONDS + "; })()",
  );
}
const hideMarker = () => evaluate("document.getElementById('" + MARKER + "')?.remove(); " + PAGE_SECONDS);

const events = [];
let cursor = { x: shot.start?.[0] ?? 900, y: shot.start?.[1] ?? 600 };
let origin = 0;
const now = () => seconds() - origin;

async function moveTo(target, zoom) {
  const box = locate(target);
  // Right of the middle, so the arrow does not hide the label.
  const to = { x: box.x + box.width * 0.7, y: box.y + box.height * 0.62 };
  const travel = Math.min(1.05, 0.6 + Math.hypot(to.x - cursor.x, to.y - cursor.y) / 2200);
  events.push({ kind: "camera", at: now(), box, zoom, fit: "action" });
  events.push({ kind: "move", at: now(), arrive: now() + travel, ...to });
  await sleep(travel);
  browser("mouse", "move", to.x, to.y);
  cursor = to;
  await sleep(0.16);
}

const actions = {
  async click(step) {
    await moveTo(step.click, step.zoom);
    events.push({ kind: "click", at: now(), ...cursor });
    browser("mouse", "down");
    await sleep(0.07);
    browser("mouse", "up");
    await sleep(step.hold ?? 0.9);
  },
  async hover(step) {
    await moveTo(step.hover, step.zoom);
    await sleep(step.hold ?? 0.9);
  },
  async drag(step) {
    await moveTo(step.drag, step.zoom ?? 1);
    const from = cursor;
    const box = locate(step.to);
    const to = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.5 };
    // The real pointer waits in the corner, so nothing under it reacts.
    browser("mouse", "move", 1, 1);
    // The page moves its own pointer: an agent-browser command takes 0.2s, too slow for a smooth drag.
    const start = evaluate(
      "(() => { const from = " + JSON.stringify(from) + ", to = " + JSON.stringify(to) + ", ease = " + dragEase + ";" +
        "const send = (type, x, y, buttons) => { const target = document.elementFromPoint(x, y) ?? document.body;" +
        "const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: type === 'move' ? -1 : 0, buttons };" +
        "target.dispatchEvent(new PointerEvent('pointer' + type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true }));" +
        "target.dispatchEvent(new MouseEvent('mouse' + type, { ...init, button: 0 })); };" +
        "send('down', from.x, from.y, 1); setTimeout(() => send('move', from.x + 8, from.y, 1), 30); const began = performance.now() + " + DRAG_WAIT * 1000 + ";" +
        "const tick = () => { if (performance.now() < began) return requestAnimationFrame(tick); const t = Math.min(1, Math.max(0, (performance.now() - began) / " + DRAG_SECONDS * 1000 + ")), e = ease(t);" +
        "send('move', from.x + 8 * (1 - e) + (to.x - from.x) * e, from.y + (to.y - from.y) * e, 1);" +
        "if (t < 1) requestAnimationFrame(tick); else setTimeout(() => send('up', to.x, to.y, 0), " + DRAG_WAIT * 1000 + "); };" +
        "requestAnimationFrame(tick); return " + PAGE_SECONDS + "; })()",
    ) - origin;
    const began = start + DRAG_WAIT;
    // The film shows the dragged item this much later than its pointer, so the drawn cursor waits for it.
    const shown = began + DRAG_LAG;
    events.push({ kind: "move", at: shown, arrive: shown + DRAG_SECONDS, held: true, ...to });
    events.push({ kind: "hold", at: start, until: shown + DRAG_SECONDS + DRAG_WAIT });
    await sleep(began + DRAG_SECONDS + DRAG_WAIT + 0.1 - now());
    cursor = to;
    browser("mouse", "move", to.x, to.y);
    await sleep(step.hold ?? 1);
  },
  async look(step) {
    events.push({ kind: "camera", at: now(), box: locate(step.look), zoom: step.zoom, fit: "area" });
    await sleep(step.hold ?? 1.6);
  },
  async type(step) {
    const start = now();
    const keys = [];
    for (const [index, key] of [...step.type].entries()) {
      keys.push(now());
      browser("keyboard", "type", key);
      await sleep(0.035 + ((index * 37) % 50) / 1000 + (key === " " ? 0.03 : 0));
    }
    events.push({ kind: "type", at: start, until: now(), keys });
    await sleep(step.hold ?? 0.6);
  },
  async press(step) {
    browser("press", step.press);
    await sleep(step.hold ?? 0.9);
  },
  async scroll(step) {
    if (step.over) await moveTo(step.over, step.zoom ?? 1);
    evaluate(
      "(() => { let el = document.elementFromPoint(" + cursor.x + "," + cursor.y + ");" +
        "const scrolls = (e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);" +
        "while (el && !scrolls(el)) el = el.parentElement; el ??= document.scrollingElement;" +
        "const from = el.scrollTop, began = performance.now(), ease = (t) => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;" +
        "const tick = (at) => { const t = Math.min(1, Math.max(0, (at - began) / " + SCROLL_SECONDS * 1000 + "));" +
        "el.scrollTo({ top: from + " + step.scroll + " * ease(t), behavior: 'instant' }); if (t < 1) requestAnimationFrame(tick); };" +
        "requestAnimationFrame(tick); })()",
    );
    await sleep(SCROLL_SECONDS);
    await sleep(step.hold ?? 0.7);
  },
  async waitFor(step) {
    const limit = seconds() + (step.timeout ?? 15);
    while (!findBox(step.waitFor)) {
      if (seconds() > limit) throw new Error(step.waitFor + " never appeared");
      await sleep(0.1);
    }
  },
  async wait(step) {
    await sleep(step.wait);
  },
};

function markerFrames() {
  const { stdout } = spawnSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", raw, "-vf", "crop=16:16:32:32,scale=1:1,format=rgb24", "-f", "rawvideo", "-"],
    { maxBuffer: 1 << 26 },
  );
  return Array.from({ length: stdout.length / 3 }, (_, i) => stdout[i * 3] > 180 && stdout[i * 3 + 1] < 90 && stdout[i * 3 + 2] > 180);
}

const screen = evaluate("[innerWidth, innerHeight, devicePixelRatio].join()");
if (screen !== VIEW.width + "," + VIEW.height + ",2") {
  throw new Error("The page is " + screen + " (width, height, density) and must be 1280,720,2. Run agent-browser close, then open the app with: agent-browser --args \"--force-device-scale-factor=2,--window-size=1280,807\" open <url>. Never use set viewport: it makes films stutter.");
}
browser("mouse", "move", cursor.x, cursor.y);
const from = { ...cursor };
let length;
let stepNumber = 0;
showMarker();
browser("record", "start", raw);
try {
  await sleep(0.5);
  origin = hideMarker();
  await sleep(0.7);
  for (const step of shot.steps) {
    stepNumber++;
    const kind = Object.keys(actions).find((key) => key in step);
    if (!kind) throw new Error("Unknown step " + JSON.stringify(step));
    await actions[kind](step);
  }
  events.push({ kind: "camera", at: now(), box: locate("all"), fit: "area" });
  await sleep(1.4);
  length = showMarker() - origin;
  await sleep(0.5);
} catch (error) {
  console.error("Step " + stepNumber + " of " + shotPath + " failed. " + error.message);
  process.exitCode = 1;
} finally {
  browser("record", "stop");
  hideMarker();
}
if (process.exitCode) process.exit();

const marked = markerFrames();
const first = marked.indexOf(false, marked.indexOf(true));
const last = marked.indexOf(true, first);
if (first < 0 || last < 0) throw new Error("The recording has no sync marks. Film it again.");
const frames = last - first;
const pace = frames / RECORDING_FPS / length;
for (const event of events) {
  for (const key of ["at", "arrive", "until"]) if (key in event) event[key] *= pace;
  if (event.keys) event.keys = event.keys.map((at) => at * pace);
}

mkdirSync("public/clips", { recursive: true });
const cut = spawnSync("ffmpeg", [
  "-y", "-loglevel", "error", "-i", raw,
  "-vf", "trim=start_frame=" + first + ":end_frame=" + last + ",setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=3",
  "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "13", "-g", "15", "-pix_fmt", "yuv420p", clip,
], { encoding: "utf8" });
if (cut.status !== 0) throw new Error(cut.stderr);
rmSync(raw);
writeFileSync("public/clips/" + name + ".json", JSON.stringify({ ...VIEW, seconds: frames / RECORDING_FPS, start: from, events }, null, 1));

const looks = events.filter((event) => event.kind === "click" || event.kind === "camera").map((event) => Math.round(event.at * RECORDING_FPS + 12));
const picks = [...new Set([0, ...looks, frames - 1])].filter((frame) => frame < frames);
spawnSync("ffmpeg", [
  "-y", "-loglevel", "error", "-i", clip,
  "-vf", "select='" + picks.map((frame) => "eq(n," + frame + ")").join("+") + "',scale=800:-1,tile=2x" + Math.ceil(picks.length / 2),
  "-frames:v", "1", "-fps_mode", "vfr", "public/clips/" + name + ".png",
]);
console.log(clip + " lasts " + (frames / RECORDING_FPS).toFixed(1) + "s. Check public/clips/" + name + ".png.");
`;
