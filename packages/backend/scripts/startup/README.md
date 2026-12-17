# Eva startup benchmark

Run from the repository root with Node, Bun, pnpm and Chrome installed. Set CHROME_PATH to use a specific Chromium executable.

    pnpm bench:startup --output before.json
    pnpm bench:startup --baseline before.json --output after.json

Use the same machine and browser for comparisons. Negative median changes mean faster. CI compares the exact base commit when its artifact is available. The first run or an expired artifact uses the fixed limits alone. The table lists those limits in milliseconds, except the compressed proxy size in KiB. Repeated metrics also fail if the median rises by both more than 50 ms and more than 50%. Treat smaller differences as possible noise. Keep the JSON files outside commits.

## What the numbers cover

Each browser scenario discards one warmup, then takes 20 measurements. The median averages the middle two. The p95 is the second slowest. Proxy start and compressed upload size are single observations.

- App startup runs the returning-user path, React, InnerApp, the Convex client, the router and the authenticated frame marker. Clerk resolves after a fixed 25 ms and a local WebSocket fixture acknowledges authentication. The route renders a minimal signed-in screen. It excludes the full production bundle, remote services, page data and actual sidebar rendering.
- Iframe open and refresh end at first contentful paint in the child, using Eva's cross-origin timing messages. The content is a fixed document with a 100 KiB script.
- External links run the handoff entry with and without a connected tab. The action and connected-tab reply are local fixtures. A local redirect stands in for the grant exchange. Link-to-paint includes the handoff. Navigation-to-paint starts at the destination navigation.
- The real generated Node proxy runs on loopback. This excludes remote authentication, sandbox wake and dev-server startup. The proxy measures request handling before forwarding and the wait for upstream headers. The asset round trip includes Brotli decoding and reading the body.
- Playwright routing disables the browser HTTP cache. These runs exercise proxy reuse independently of browser disk caching.

## Production checks

In browser DevTools, record a reload in Performance and inspect the Timings track. The eva-clerk-ready, eva-convex-connected and eva-convex-ready marks are relative to the start of navigation. The eva-shell-frame measure ends two animation frames after the authenticated shell commits. It is a paint opportunity, not proof that route data loaded. Use Preserve log and record across navigation to see eva-preview-handoff-connected or eva-preview-handoff-standalone. Inspect the preview document in Network for Server-Timing entries eva-proxy and eva-upstream. These browser timings stay local. The benchmark does not collect customer URLs, credentials or production data.
