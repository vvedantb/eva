# Preview delivery and browser timings

- Embedded apps and shared links now use the same access checks, signed health check, fallback and grant loader. Opening a paused link still handles wake-up separately.
- Hover or focus the Preview tab of a running sandbox to preconnect to a recently verified provider address. This does not issue a grant or start a server.
- Send HTML preload headers immediately. Scan each head chunk once and reuse the generated injection tag. Keep the whole-document rewrite for custom tabs, desktop and editor.
- Preserve upstream cache rules. Give versioned Vite dependency URLs and fingerprinted build assets without an explicit policy a private browser cache. Editable modules with validators revalidate.
- Browser User Timing entries measure preview navigation to first contentful paint and load, plus iframe tab selection or refresh to first paint. Inspect the Performance panel in the relevant frame. These measurements stay local. First paint can be a loading screen.
