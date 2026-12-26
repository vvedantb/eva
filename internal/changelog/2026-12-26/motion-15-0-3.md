# Motion 15.0.3

## Before

- `apps/web` declared motion `^12.33.0`, which resolved to 12.38.0.

## After

- `apps/web` pins motion `15.0.3`.
- Bundle budgets are raised on purpose for Motion 15: `apps/web` `bundle.appGzipKiB` from 480 to 510 KiB, and the comments-ui gzip budget from 320 to 340 KiB.
