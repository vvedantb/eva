# Motion 15.0.3

## Before

- `apps/web` declared motion `^12.33.0`, which resolved to 12.38.0.

## After

- `apps/web` pins motion `15.0.3`.
- The web build resolves `motion/react` to `framer-motion`, so lazy animation features stay out of the initial bundle and `bundle.appGzipKiB` stays at 480 KiB.
- The comments-ui gzip budget goes from 320 to 340 KiB for the larger Motion 15 bundle.
