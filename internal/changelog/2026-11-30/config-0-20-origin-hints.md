# Origin hints come from @vvedantb/config

- `@vvedantb/config` is now ^0.20.0. Its `originHints` Vite plugin replaces `apps/web/vite/originHints.ts`, so V apps and eva share one copy.
- The plugin adds its tags at the start of `<head>`, so `index.html` and `preview-auth.html` no longer need the `<!-- origin-hints -->` placeholder.
- The Clerk UI script now gets the Clerk UI attributes; the old local plugin gave it the Clerk JS attributes.
- `apps/web` lists `@vvedantb/config` itself, because Vercel installs with `--filter @eva/web...` and does not install root dependencies.
