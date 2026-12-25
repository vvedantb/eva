/** How the video looks: the titles, the camera, the cursor and the cuts. */
export const INDEX = String.raw`import { cancelRender, Composition, continueRender, delayRender, registerRoot, staticFile, Still } from "remotion";
import { FPS } from "../timeline.mjs";
import story from "./resolved.json";
import { Poster, Video } from "./Video.jsx";

if (story.font) {
  const waiting = delayRender("Loading the font");
  new FontFace("Brand", "url(" + staticFile(story.font) + ")", { weight: "100 900" }).load().then((face) => {
    document.fonts.add(face);
    continueRender(waiting);
  }).catch(cancelRender);
}

registerRoot(() => (
  <>
    <Composition
      id="Video"
      component={Video}
      defaultProps={{ story }}
      width={1920}
      height={1080}
      fps={FPS}
      durationInFrames={story.frames}
    />
    <Still id="Poster" component={Poster} defaultProps={{ story }} width={1920} height={1080} />
  </>
));
`;

export const VIDEO = String.raw`import { AbsoluteFill, Html5Audio, Img, Sequence, spring, staticFile, useCurrentFrame } from "remotion";
import { FPS, OVERLAP } from "../timeline.mjs";
import { Demo } from "./Demo.jsx";
import { ramp, useRise, Words } from "./motion.jsx";

const FONT = "Brand, Inter, 'Helvetica Neue', Arial, sans-serif";
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0'/%3E%3C/filter%3E%3Crect width='240' height='240' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function Video({ story }) {
  const { theme, scenes } = story;
  return (
    <Stage theme={theme}>
      {scenes.map((scene, index) => {
        const isLast = index === scenes.length - 1;
        return (
          <Sequence key={index} from={scene.from} durationInFrames={scene.frames + (isLast ? 0 : OVERLAP)}>
            <Cut frames={scene.frames} isFirst={index === 0} isLast={isLast}>
              <Scene scene={scene} story={story} />
            </Cut>
          </Sequence>
        );
      })}
      <Html5Audio src={staticFile("music.wav")} />
    </Stage>
  );
}

/** The still that emails link to the video with. It shows no recording, because anyone with its address can open it. */
export function Poster({ story }) {
  const { theme } = story;
  const scene = story.scenes.find(({ kind }) => kind === "title") ?? { ...story.scenes[0], text: "" };
  return (
    <Stage theme={theme}>
      <Card scene={{ ...scene, kind: "title" }} story={story}>
        <svg width="190" height="190" viewBox="0 0 190 190" style={{ marginTop: 62 }}>
          <circle cx="95" cy="95" r="95" fill={theme.foreground} />
          <path d="M76 59.5v71l59-35.5z" fill={theme.background} stroke={theme.background} strokeWidth="9" strokeLinejoin="round" />
        </svg>
      </Card>
    </Stage>
  );
}

function Stage({ theme, children }) {
  return (
    <AbsoluteFill style={{ background: theme.background, color: theme.foreground, fontFamily: FONT }}>
      <Backdrop theme={theme} />
      {children}
      <AbsoluteFill style={{ backgroundImage: GRAIN, opacity: 0.045, mixBlendMode: "overlay" }} />
    </AbsoluteFill>
  );
}

function Backdrop({ theme }) {
  const t = useCurrentFrame() / FPS;
  const glow = (x, y, size, colour, strength) =>
    "radial-gradient(" + size + "px circle at " + x + "% " + y + "%, color-mix(in oklab, " + colour + " " + strength + "%, transparent), transparent 70%)";
  const turned = (degrees) => "oklch(from " + theme.accent + " l c calc(h + " + degrees + "))";
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: [
            glow(80 + Math.sin(t / 3.1) * 9, 4 + Math.cos(t / 3.7) * 9, 1150, theme.accent, 34),
            glow(10 + Math.cos(t / 4.3) * 9, 96 + Math.sin(t / 3.3) * 8, 1050, turned(55), 22),
            glow(46 + Math.sin(t / 5.1) * 14, 118, 900, turned(-45), 18),
          ].join(","),
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: "radial-gradient(color-mix(in oklab, " + theme.foreground + " 16%, transparent) 1.4px, transparent 1.5px)",
          backgroundSize: "44px 44px",
          backgroundPosition: t * 5 + "px " + t * 3 + "px",
          maskImage: "radial-gradient(900px circle at 74% 26%, black, transparent)",
          opacity: 0.55,
        }}
      />
    </AbsoluteFill>
  );
}

function Cut({ frames, isFirst, isLast, children }) {
  const frame = useCurrentFrame();
  const enter = isFirst ? 1 : ramp(frame, 0, OVERLAP * 1.6, [0, 1]);
  const leave = isLast ? 0 : ramp(frame, frames - 6, frames + OVERLAP, [0, 1]);
  const blur = (1 - enter) * 12 + leave * 22;
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(enter, 1 - leave),
        transform: "scale(" + (0.94 + enter * 0.06 + leave * 0.16) + ")",
        filter: blur > 0.05 ? "blur(" + blur + "px)" : "none",
      }}
    >
      {children}
    </AbsoluteFill>
  );
}

function Scene({ scene, story }) {
  if (scene.kind === "demo") return <Demo scene={scene} theme={story.theme} />;
  if (scene.kind === "list") return <List scene={scene} theme={story.theme} />;
  return <Card scene={scene} story={story} />;
}

function Card({ scene, story, children }) {
  const { theme, logo } = story;
  const frame = useCurrentFrame();
  // The opening title is there from frame 0, because players show that frame as the still.
  const start = scene.kind === "title" ? -60 : 4;
  const pop = spring({ frame: frame - start, fps: FPS, config: { damping: 13, mass: 0.7 } });
  const line = useRise(start + 26, { distance: 26, blur: 10 });
  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "0 200px",
        transform: "scale(" + (1 + (frame / scene.frames) * 0.045) + ")",
      }}
    >
      {logo ? (
        <div style={{ position: "relative", marginBottom: 56, transform: "scale(" + pop + ")" }}>
          <div
            style={{
              position: "absolute",
              inset: -120,
              background: "radial-gradient(circle, color-mix(in oklab, " + theme.accent + " 55%, transparent), transparent 65%)",
              opacity: 0.55 + Math.sin(frame / 24) * 0.12,
            }}
          />
          <Img src={staticFile(logo)} style={{ position: "relative", height: 128, display: "block" }} />
        </div>
      ) : null}
      <Words text={scene.title} delay={start + 6} theme={theme} size={148} />
      {scene.text ? <div style={{ fontSize: 46, color: theme.muted, marginTop: 34, ...line }}>{scene.text}</div> : null}
      {children}
    </AbsoluteFill>
  );
}

function List({ scene, theme }) {
  return (
    <AbsoluteFill style={{ flexDirection: "row", alignItems: "center", gap: 110, padding: "0 150px" }}>
      <div style={{ width: 560, flexShrink: 0 }}>
        <Words text={scene.title} delay={4} theme={theme} size={124} />
      </div>
      <div style={{ flex: 1, display: "grid", gap: 26 }}>
        {scene.items.map((item, index) => (
          <Item key={index} delay={20 + index * 20} theme={theme}>
            {item}
          </Item>
        ))}
      </div>
    </AbsoluteFill>
  );
}

function Item({ delay, theme, children }) {
  const frame = useCurrentFrame();
  const tick = ramp(frame, delay + 14, delay + 38, [30, 0]);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 30,
        padding: "32px 38px",
        borderRadius: 28,
        fontSize: 40,
        fontWeight: 500,
        letterSpacing: "-0.01em",
        lineHeight: 1.25,
        background: "color-mix(in oklab, " + theme.foreground + " 7%, transparent)",
        boxShadow: "inset 0 1px 0 color-mix(in oklab, " + theme.foreground + " 14%, transparent), 0 24px 60px rgba(0,0,0,0.22)",
        ...useRise(delay, { distance: 70, blur: 12 }),
      }}
    >
      <svg width="50" height="50" viewBox="0 0 50 50" style={{ flexShrink: 0 }}>
        <circle cx="25" cy="25" r="25" fill={theme.accent} />
        <path d="M15 25.5l7 7L35.5 18" fill="none" stroke={theme.background} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="30" strokeDashoffset={tick} />
      </svg>
      {children}
    </div>
  );
}
`;

export const DEMO = String.raw`import { useMemo } from "react";
import { AbsoluteFill, Freeze, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame } from "remotion";
import { FPS, HEADLINE } from "../timeline.mjs";
import { cameraAt, cameraMoves, cursorAt, ramp, SCREEN, Words } from "./motion.jsx";

const SCREEN_LEAD = 14;

export function Demo({ scene, theme }) {
  const frame = useCurrentFrame();
  const leave = ramp(frame, HEADLINE - 18, HEADLINE + 12, [0, 1]);
  return (
    <AbsoluteFill>
      {leave < 1 ? (
        <AbsoluteFill
          style={{
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: "0 220px",
            opacity: 1 - leave,
            transform: "translateY(" + leave * -170 + "px) scale(" + (1 - leave * 0.12) + ")",
            filter: leave > 0 ? "blur(" + leave * 14 + "px)" : "none",
          }}
        >
          <Words text={scene.title} delay={2} theme={theme} size={136} />
        </AbsoluteFill>
      ) : null}
      <Sequence from={HEADLINE - SCREEN_LEAD}>
        <Screen scene={scene} theme={theme} />
      </Sequence>
      <Sequence from={HEADLINE + 16}>
        <Caption scene={scene} theme={theme} />
      </Sequence>
    </AbsoluteFill>
  );
}

function Screen({ scene, theme }) {
  const { film } = scene;
  const frame = useCurrentFrame();
  const moves = useMemo(() => cameraMoves(film), [film]);
  const now = (frame - SCREEN_LEAD) / FPS;
  const view = cameraAt(moves, now);
  const land = spring({ frame, fps: FPS, config: { damping: 200, mass: 1.1 }, durationInFrames: 62 });
  // 3D makes every frame slow to paint, so it is on only while the window lands.
  const isLanding = land < 0.9995;
  const unit = SCREEN.width / film.width;
  return (
    <AbsoluteFill style={isLanding ? { perspective: 2200, perspectiveOrigin: "50% 40%" } : undefined}>
      <div
        style={{
          position: "absolute",
          left: SCREEN.x,
          top: SCREEN.y,
          width: SCREEN.width,
          height: SCREEN.height,
          transformOrigin: "0 0",
          transform: "translate(" + view.x + "px," + view.y + "px) scale(" + view.scale + ")",
          transformStyle: isLanding ? "preserve-3d" : "flat",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            opacity: Math.min(1, land * 1.8),
            transformOrigin: "50% 100%",
            transform: isLanding ? "translateY(" + (1 - land) * 420 + "px) rotateX(" + (1 - land) * 26 + "deg) scale(" + (0.9 + land * 0.1) + ")" : "none",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: 22,
              overflow: "hidden",
              background: theme.background,
              boxShadow:
                "0 0 0 1.5px color-mix(in oklab, " + theme.foreground + " 16%, transparent), 0 60px 140px rgba(0,0,0,0.55), 0 0 160px color-mix(in oklab, " + theme.accent + " 16%, transparent)",
            }}
          >
            <Freeze frame={Math.max(0, frame - SCREEN_LEAD)}>
              <OffthreadVideo muted src={staticFile("clips/" + scene.clip + ".mp4")} style={{ width: "100%", height: "100%", display: "block" }} />
            </Freeze>
          </div>
          {film.events.map((event, index) =>
            event.kind === "click" ? <Ripple key={index} age={now - event.at} x={event.x * unit} y={event.y * unit} zoom={view.scale} accent={theme.accent} /> : null,
          )}
          <Cursor state={cursorAt(film, now)} unit={unit} zoom={view.scale} />
        </div>
      </div>
    </AbsoluteFill>
  );
}

function Ripple({ age, x, y, zoom, accent }) {
  if (age < 0 || age > 0.75) return null;
  const grow = 1 - (1 - age / 0.75) ** 3;
  const size = (150 * grow) / zoom ** 0.5;
  return (
    <div
      style={{
        position: "absolute",
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: "50%",
        opacity: 1 - grow,
        background: "color-mix(in oklab, " + accent + " 34%, transparent)",
        boxShadow: "0 0 0 " + 4 / zoom + "px " + accent,
      }}
    />
  );
}

function Cursor({ state, unit, zoom }) {
  const size = (58 / zoom ** 0.45) * (1 - state.press * 0.2);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      style={{
        position: "absolute",
        left: state.x * unit - size * 0.17,
        top: state.y * unit - size * 0.1,
        opacity: state.opacity,
        overflow: "visible",
        transformOrigin: "17% 10%",
        transform: "rotate(" + state.lean + "deg)",
        filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.45))",
      }}
    >
      <path d="M5.5 3.2v21.3l5.4-4.8 3.6 8.2 4.3-1.9-3.6-8 7.3-.6z" fill="#0b0b0c" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function Caption({ scene, theme }) {
  const frame = useCurrentFrame();
  const shown = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 40 });
  if (!scene.text) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 34, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          padding: "15px 34px 17px",
          borderRadius: 999,
          fontSize: 34,
          fontWeight: 500,
          letterSpacing: "-0.01em",
          background: "color-mix(in oklab, " + theme.background + " 88%, " + theme.foreground + ")",
          boxShadow: "0 0 0 1.5px color-mix(in oklab, " + theme.foreground + " 14%, transparent), 0 18px 50px rgba(0,0,0,0.5)",
          opacity: shown,
          transform: "translateY(" + (1 - shown) * 50 + "px)",
        }}
      >
        {scene.text}
      </div>
    </div>
  );
}
`;

export const MOTION = String.raw`import { Easing, interpolate, spring, useCurrentFrame } from "remotion";
import { dragEase, FPS } from "../timeline.mjs";

export const FRAME = { width: 1920, height: 1080 };
export const SCREEN = { width: 1632, height: 918, x: 144, y: 40 };
const CAMERA_SECONDS = 1.05;
const CENTRE = { x: 960, y: 510 };
const REST = { scale: 1, x: 0, y: 0 };

const glide = Easing.bezier(0.62, 0, 0.12, 1);
const reach = Easing.bezier(0.5, 0, 0.14, 1);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const part = (now, start, length) => clamp((now - start) / length, 0, 1);

/** Moves the box to the middle of the frame, and never shows more margin than the resting view. */
function viewOf(event, unit) {
  const box = event.box;
  const share = event.fit === "action" ? { width: 0.34, height: 0.3 } : { width: 0.82, height: 0.8 };
  const fitted = Math.min((share.width * SCREEN.width) / (box.width * unit), (share.height * SCREEN.height) / (box.height * unit));
  const scale = event.zoom ?? (event.fit === "action" ? clamp(fitted, 1.3, 1.85) : clamp(fitted, 1, 2.1));
  const place = (middle, centre, offset, size) => clamp(centre - offset - middle * unit * scale, size * (1 - scale), 0);
  return {
    scale,
    x: place(box.x + box.width / 2, CENTRE.x, SCREEN.x, SCREEN.width),
    y: place(box.y + box.height / 2, CENTRE.y, SCREEN.y, SCREEN.height),
  };
}

/** True when the target already sits well inside the view, so the camera can hold still. */
function alreadyFramed(view, event, unit) {
  if (event.fit !== "action" || event.zoom !== undefined || view.scale < 1.25) return false;
  const inside = (start, size, offset, limit) => {
    const from = start * unit * view.scale + offset;
    return from > limit * 0.14 && from + size * unit * view.scale < limit * 0.86;
  };
  return (
    inside(event.box.x, event.box.width, view.x + SCREEN.x, FRAME.width) &&
    inside(event.box.y, event.box.height, view.y + SCREEN.y, FRAME.height)
  );
}

export function cameraMoves(film) {
  const unit = SCREEN.width / film.width;
  const moves = [];
  for (const event of film.events) {
    if (event.kind !== "camera") continue;
    const view = moves.at(-1)?.view ?? REST;
    if (!alreadyFramed(view, event, unit)) moves.push({ at: event.at, view: viewOf(event, unit) });
  }
  return moves;
}

export function cameraAt(moves, now) {
  let view = REST;
  moves.forEach((move, index) => {
    if (now < move.at) return;
    const until = Math.min(now, moves[index + 1]?.at ?? now);
    const t = glide(part(until, move.at, CAMERA_SECONDS));
    const from = view;
    const mix = (key) => from[key] + (move.view[key] - from[key]) * t;
    view = { scale: mix("scale"), x: mix("x"), y: mix("y") };
  });
  return view;
}

export function cursorAt(film, now) {
  let point = film.start;
  let lean = 0;
  for (const move of film.events) {
    if (move.kind !== "move" || now < move.at) continue;
    const t = (move.held ? dragEase : reach)(part(now, move.at, move.arrive - move.at));
    const dx = move.x - point.x;
    const dy = move.y - point.y;
    const bow = move.held ? 0 : Math.sin(Math.PI * t) * 0.07;
    lean = Math.sin(Math.PI * t) * clamp(dx / 90, -7, 7);
    point = { x: point.x + dx * t - dy * bow, y: point.y + dy * t + dx * bow };
  }
  const press = film.events
    .filter((event) => event.kind === "click")
    .reduce((most, click) => Math.max(most, 1 - Math.abs(clamp((now - click.at + 0.08) / 0.24, 0, 1) * 2 - 1)), 0);
  const holding = film.events
    .filter((event) => event.kind === "hold")
    .reduce((most, hold) => Math.max(most, Math.min(part(now, hold.at - 0.08, 0.12), 1 - part(now, hold.until, 0.15))), 0);
  const typing = film.events
    .filter((event) => event.kind === "type")
    .reduce((most, type) => Math.max(most, Math.min(part(now, type.at, 0.25), 1 - part(now, type.until + 0.1, 0.3))), 0);
  return { ...point, lean, press: Math.max(press, holding), opacity: 1 - typing };
}

export function useRise(delay, { distance = 44, blur = 14, frames = 40 } = {}) {
  const frame = useCurrentFrame();
  const shown = spring({ frame: frame - delay, fps: FPS, config: { damping: 200, mass: 0.7 }, durationInFrames: frames });
  return {
    opacity: shown,
    transform: "translateY(" + (1 - shown) * distance + "px)",
    filter: shown < 0.995 ? "blur(" + (1 - shown) * blur + "px)" : "none",
  };
}

export const ramp = (frame, from, to, out, easing = glide) =>
  interpolate(frame, [from, to], out, { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });

export function Words({ text, delay, theme, size }) {
  return (
    <div
      style={{
        fontSize: size,
        fontWeight: 600,
        letterSpacing: "-0.035em",
        lineHeight: 1.08,
        textWrap: "balance",
      }}
    >
      {text.split(" ").map((word, index) => (
        <Word key={index} delay={delay + index * 4} theme={theme}>
          {word}
        </Word>
      ))}
    </div>
  );
}

function Word({ delay, theme, children }) {
  return (
    <span
      style={{
        display: "inline-block",
        marginRight: "0.24em",
        paddingBottom: "0.12em",
        marginBottom: "-0.12em",
        backgroundImage: "linear-gradient(180deg, " + theme.foreground + " 30%, color-mix(in oklab, " + theme.foreground + " 62%, " + theme.accent + "))",
        backgroundClip: "text",
        color: "transparent",
        ...useRise(delay, { distance: 58, blur: 16 }),
      }}
    >
      {children}
    </span>
  );
}
`;

export const STORY = String.raw`{
  "theme": { "background": "#0b0c0f", "foreground": "#fbfcfd", "muted": "#9ca3af", "accent": "#818cf8" },
  "scenes": [
    { "kind": "title", "title": "What's new this week", "text": "21 December 2026", "seconds": 3 },
    { "kind": "demo", "title": "Name of the feature", "text": "What the viewer can now do", "clip": "feature" },
    { "kind": "list", "title": "Also new", "items": ["First change", "Second change", "Third change"], "seconds": 5 },
    { "kind": "outro", "title": "Try it today", "text": "", "seconds": 3 }
  ]
}
`;
