# TypeScript 7.1.2 across the workspace

## Before

- The root and the phone app declared TypeScript `^5.9.0`. Web and backend declared `7.0.1-rc`.
- The release-age exclude list still had entries for versions past the 7-day soak.

## After

- The root, web, phone app and backend all declare TypeScript `7.1.2`.
- The excludes for `@vvedantb/redline`, `@web-kits/motion-blur`, `@json-render/core`, `@json-render/react`, `tsrs` and `@tsrs/*` are gone.
