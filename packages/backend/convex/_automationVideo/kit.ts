import { FILM } from "./kitFilm";
import { MAKE, MUSIC, PACKAGE, TIMELINE } from "./kitRender";
import { DEMO, INDEX, MOTION, STORY, VIDEO } from "./kitScenes";

export const VIDEO_KIT_DIR = "/tmp/run-video";
export const VIDEO_OUTPUT_PATH = `${VIDEO_KIT_DIR}/out/video.mp4`;
export const VIDEO_POSTER_PATH = `${VIDEO_KIT_DIR}/out/poster.jpeg`;

/**
 * The Remotion project Eva writes into the sandbox before the video agent
 * starts. The agent films each feature with `film.mjs` and fills in
 * `story.json`; `make.mjs` does the rest. Kept free of backticks so each file
 * stays a plain raw string.
 */
export const VIDEO_KIT_FILES: Readonly<Record<string, string>> = {
  "package.json": PACKAGE,
  "film.mjs": FILM,
  "timeline.mjs": TIMELINE,
  "music.mjs": MUSIC,
  "make.mjs": MAKE,
  "src/index.jsx": INDEX,
  "src/Video.jsx": VIDEO,
  "src/Demo.jsx": DEMO,
  "src/motion.jsx": MOTION,
  "src/story.json": STORY,
};
