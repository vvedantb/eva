# Production Convex deploys work again

## Before
- Every production deploy with a Convex deploy key failed from #2276 on. `_notifications/sendClaimed.ts` imports `email.ts`, which uses SendGrid and Node APIs, but had no `"use node"` directive.
- CI stayed green: typecheck and tests never bundle the functions for the Convex runtime.

## After
- `sendClaimed.ts` has the directive.
- `convexRuntimeBundle.test.ts` bundles every file without `"use node"` the way a deploy does, so CI fails on this mistake.
