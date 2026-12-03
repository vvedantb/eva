# Faster initial and refresh load

- `vite.config.ts` marks `packages/backend` and `packages/shared` modules as side-effect free for the web build. Before, one `@eva/backend` import in a route stub pulled the whole barrel into the entry: email templates, automation prompts, table validators. Measured first-load JS and CSS went from 545 KB to 448 KB gzip and from 144 to 95 files.
- The `vendor-radix` chunk group is gone. It forced every Radix primitive into the entry. Each primitive now loads with the chunk that uses it.
- `vercel.json` serves `/assets/*` with `Cache-Control: public, max-age=31536000, immutable`. The file names are content-hashed, so a refresh no longer revalidates about 300 files with 304 round trips.
- Measured on a local production build, signed in on `/home`, 40 ms latency and 2x CPU throttle, median of 7 runs: cold first paint 1232 ms to 872 ms, refresh first paint 1220 ms to 208 ms, refresh home-ready 2417 ms to 868 ms.
