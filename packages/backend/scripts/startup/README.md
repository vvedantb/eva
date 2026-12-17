# Eva startup benchmark

Run from the repository root with Node, Bun, pnpm and Chrome installed. Set CHROME_PATH to use a specific Chromium executable.

    pnpm bench:startup --output before.json
    pnpm bench:startup --baseline before.json --output after.json

Use the same machine and browser for comparisons. Negative median changes mean faster. CI compares the exact base commit when its artifact is available. The first run or an expired artifact uses the fixed limits alone. The table lists those limits in milliseconds, except the compressed proxy size in KiB. Repeated metrics also fail if the median rises by both more than 50 ms and more than 50%. Treat smaller differences as possible noise. Keep the JSON files outside commits.

## What the numbers cover

Each browser scenario discards one warmup, then takes 20 measurements. The median averages the middle two. The p95 is the second slowest. Proxy start and compressed upload size are single observations.

- App startup runs the returning-user path, React, InnerApp, the Convex client, the router and the authenticated frame marker. Clerk resolves after a fixed 25 ms and a local WebSocket fixture acknowledges authentication. The route renders a minimal signed-in screen. It excludes the full production bundle, remote services, page data and actual sidebar rendering.
- Iframe open and refresh end at first contentful paint in the child, using Eva's cross-origin timing messages. The content is a fixed document with a 100 KiB script.
- External links run the handoff entry with and without a connected tab. The action and connected-tab reply are local fixtures. In the connected case the fallback action waits 500 ms so the test measures the peer path. A fallback win fails the test. A local redirect stands in for the grant exchange. Link-to-paint includes the handoff. Navigation-to-paint starts at the destination navigation.
- The real generated Node proxy runs on loopback. This excludes remote authentication, sandbox wake and dev-server startup. The proxy measures request handling before forwarding and the wait for upstream headers. The asset round trip includes Brotli decoding and reading the body.
- Playwright routing disables the browser HTTP cache. These runs exercise proxy reuse independently of browser disk caching.

## Production checks

In browser DevTools, record a reload in Performance and inspect the Timings track. The eva-clerk-ready, eva-convex-connected and eva-convex-ready marks are relative to the start of navigation. The eva-shell-frame measure ends two animation frames after the authenticated shell commits. It is a paint opportunity, not proof that route data loaded. Use Preserve log and record across navigation to see eva-preview-handoff-connected or eva-preview-handoff-standalone. Inspect the preview document in Network for Server-Timing entries eva-proxy and eva-upstream. These browser timings stay local. The benchmark does not collect customer URLs, credentials or production data.

## Interaction and resource checks

The interaction fixture runs real Eva chat filtering, turn windowing and thread search on 1,000 messages with simple React rows. It measures a route change, a 100-item sidebar, opening and switching chats, a local send, a streaming update, search and a scroll sequence. The streamRows counter counts row renders for a single update. slowFrames counts intervals over 34 ms across nine frame gaps. heapGrowthKiB compares post-GC JavaScript heap before and after 50 mount/unmount cycles. This can catch leaks in the exercised paths, not every retention bug.

The mobile pass uses a 390 by 844 Chrome viewport, 4x CPU slowdown and constrained networking. The fixture WebSocket is intercepted locally and does not experience cellular latency. reads counts Convex wire subscriptions for two identical observers. bytes counts UTF-8 protocol traffic in that fixture. These are not billed database row reads or a native phone benchmark.

Local workspace setup uses a temporary Git repository and clone. The file and Git timers cover local disk operations. The dev-server benchmark starts Vite middleware, serves it through the generated proxy, edits a module and requires the page to update without navigating. CI measures the freshly built web app and preview entry assets plus their modulepreloads, compressed individually with gzip, and all emitted JavaScript uncompressed. Set EVA_BUNDLE_DIR to a web dist directory to include sizes locally.

## Production metrics

Run pnpm perf:production from an authorized Convex checkout to see the most recent 24 hours. The internal performanceMetrics:summary function accepts hours from 1 to 168 and indicates when the latest 1,000 batches truncate a report. Counts, median, p95 and p99 are split by web, compact viewport and server. Treat small samples as directional. Untrusted browser counters are diagnostic only.

Ten percent of production page loads are eligible. Browser reporting requires an authenticated Eva session and respects Do Not Track and Global Privacy Control. The browser sends at most 64 numeric entries per batch after ten seconds, every minute and when hidden. Per-metric observations are capped. Only fixed metric names, values and a viewport class go into the samples table, alongside Convex document metadata. No query arguments, chat text, URLs or user identifiers are stored there. The hourly purge removes batches older than seven days. Server-side operational timings are sampled independently at 10%.

Server timings include successful requested wakes, workspace preparation, Git sync with checkout, dev-server launch and agent launch. Browser previewDevReady measures polling until ready. agentFirstText starts at a user send and ends on the first observed streaming text for a new assistant turn. streamFrame measures a streaming commit to the next frame. messageLocal observes a new user row. Sidebar and file timings start when mounted or selected. Convex counters track active observer overlap, first update time, and text frame payload bytes before transport compression. Activity counts cover a flush interval, which may be shorter than a minute.

The HMR benchmark leaves 100 ms between edits to clear the file watcher's 50 ms change throttle. The timer starts immediately before each write.
