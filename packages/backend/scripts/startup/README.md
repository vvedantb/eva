# Eva startup benchmark

Run from the repository root with Node, Bun, pnpm and Chrome installed. Set CHROME_PATH to use a specific Chromium executable.

    pnpm bench:startup --output before.json
    pnpm bench:startup --baseline before.json --output after.json
    pnpm bench:startup --suite interactions

Without `--suite` both suites run. `startup` covers app start, previews, handoff, the dev server and bundle sizes. `interactions` covers route and chat interactions, memory and streaming. CI runs each suite, and the backend suite, on its own runner.

Use the same machine and browser for comparisons. Negative median changes mean faster. CI compares the exact base commit when its artifact is available. The first run or an expired artifact uses the fixed limits alone. The table lists those limits in milliseconds, except the compressed proxy size in KiB. Repeated metrics also fail if the median rises by both more than 50 ms and more than 30%. Treat smaller differences as possible noise. Keep the JSON files outside commits.

## Backend builds and MCP

Run `pnpm bench:backend --output backend.json` and pass `--baseline backend.json` on subsequent runs. CI keeps one result per suite and compares the same base commit. Run `pnpm bench:scale` for Inbox, Needs You and the other query limits, including separate chats and alerts.

The backend suite uses temporary outputs and fresh incremental TypeScript caches. Three forced comments builds include Node startup and the first build. Five repeats must hit the cache. The callback, annotation and benchmark runner scripts each build once to warm their typecheck cache, then run three times. For these small samples p95 is the maximum. Comments builds also have a 1,900-module limit.

Reviews exercises the web query cache and Convex actions with mock GitHub responses. After a warmup, 20 samples time the first 100 rows, all 300 rows, a forced PR overview and a cached revisit. The benchmark checks that the first page is available before the remaining request, pagination stops at three GitHub pages, hovering and opening share one overview, and revisiting makes no extra requests. These timings exclude GitHub latency and browser rendering.

MCP uses the local Convex handler and a fixture with no Supabase credentials. It discards one warmup and times 20 requests per method. The direct call rejects a malformed document ID inside the tool so it exercises dispatch without contacting a remote database. The fixture counts discovery calls and checks response contents. These times exclude network latency, bearer authentication and external services.

See `backend.mjs` for absolute limits. A median increase over 30% fails when it also exceeds 3 ms for Reviews and MCP or 50 ms for builds. The tool list is limited to 150 KiB and 5% growth.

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

## Live checks

- Run pnpm bench:sessions from a trusted workstation. Sign in to the isolated Chrome window and open a session chat. The runner navigates back to Home and reopens the route 50 times after warmup. To rotate multiple sessions, provide EVA_SESSION_PATHS as comma-separated paths and EVA_BENCH_STORAGE as the path to a private Playwright storage state outside the repository. Use a dedicated test account and idle sessions. The browser runs the real application, including its normal reads and wake behavior. The benchmark fails above 8 MiB retained JS heap growth or two additional live Convex wire subscriptions after garbage collection. A full reload or absent connection invalidates the test. Memory growth is a regression signal, not proof of a leak.
- Run pnpm bench:database from a production-linked Convex checkout. It aggregates completion counters from up to EVA_LOG_LIMIT recent log events (default 1000). The live stream closes after the limit, 1.5 seconds of inactivity after data, or 15 seconds. No raw events are written. Estimates use decimal GB and [Convex database I/O overage rates](https://www.convex.dev/pricing) of $0.22 for Starter and $0.20 for Professional as of 2026-12-17. Override with EVA_DB_USD_PER_GB. These estimates assume the entire sample is above the included allowance, exclude other charges and are not a bill.
- Run pnpm bench:remote with Bun, Node 24 and a linked Vercel project with a fresh OIDC token, or VERCEL_TOKEN, VERCEL_TEAM_ID and VERCEL_PROJECT_ID. It creates a disposable persistent VM with no published ports, prepares a Git workspace, installs the web app's Vite version, stops and resumes the VM, and checks original and edited HTML through Eva's loopback proxy. The operation incurs sandbox usage. The script deletes its VM and orphaned snapshots in finally. Limits in ms are 30000 for creation and wake, 10000 for workspace, 12000 for Vite through proxy and 5000 for edit to response. Local HMR separately checks in-browser rendering. For trusted main pushes only, configure repository variables EVA_REMOTE_BENCH=1, EVA_BENCH_TEAM_ID and EVA_BENCH_PROJECT_ID and the secret EVA_BENCH_VERCEL_TOKEN. Use an isolated benchmark project. Fork PRs get no credential.
- For device checks, build a release-mode test app with EXPO_PUBLIC_EVA_BENCH=1 and sign in once. Set EVA_IOS_BUNDLE_ID during both build and test to opt into an iOS target on macOS. With Maestro and a connected device, run pnpm bench:native android or pnpm bench:native ios. Each of five process launches must reach the signed-in marker within 20 seconds. JS module evaluation to the signed-in frame has an 8-second budget. During 120 frame intervals at most 12 may exceed 34 ms and p95 must be at most 50 ms. The harness preserves app data and clears temporary output. Production samples 10% of native launches by platform. Interactive sign-in and background interruptions can skew timings. These are JS frame measurements.
- The signed runtime heartbeat reports 10% of attempts with text under server.agentFirstDelta or server.agentFirstBlock. Timings start at the provider attempt or daemon turn and end at the first nonempty canonical assistant text event, before browser delivery. Providers may batch tokens. Thinking and tool events do not count. Missing leases, old callback bundles, short-lived workers and failed deliveries may leave gaps.

## Regression coverage

- CI runs pnpm bench:scale against an isolated Convex test database with 10,000 tasks and 100,000 messages. Use it to compare the same fixture across commits. In-memory index scans have different costs from hosted Convex.
- CI runs pnpm bench:agents with 5, 10 and 20 concurrent workers. It replays synthetic text and tool events through the runtime parser and resets turns on cancellation. It makes no model calls. Real tool durations and gaps between text events are sampled through the next signed heartbeat.
- pnpm bench:startup includes cold and warm previews, four simultaneous frames, a 4 MiB proxy transfer, a 150-module HMR graph, route switches, composer and palette input, a 10,000-line diff with a visible window and sustained streaming. Set EVA_STREAM_SECONDS for longer streams. The browser fixtures use controlled authentication and data. The compressed bundle comparison allows 5% growth over an available baseline.
- pnpm bench:database --output baseline.json saves aggregates. Compare with pnpm bench:database --baseline baseline.json --strict. Queries with at least five calls target p95 under 100 ms and get document checks. Every observed query execution counts toward the 250 ms warning and 500 ms regression thresholds, even a single outlier. The report includes maxMs, over250 and over500. Strict mode fails on any alert. Production build logs cover the sampled window only. Production builds log a short, non-blocking post-deploy sample. A quiet deployment may have too few requests to compare. Same-request query counts miss asynchronous subscription updates. Use pnpm bench:sessions for client-side observations. I/O per active user uses recent presence when available or EVA_ACTIVE_USERS. It is a window estimate.
- Set EVA_BENCH_STORAGE to a private Playwright storage state file for a test account and EVA_BENCH_ORIGIN to the target origin. Keep credentials outside the repo. Run pnpm bench:soak for eight hours or pass --minutes 10 for a smoke test. Ten tabs exercise disconnect and browser freeze recovery, then measure CPU time, network and retained heap. Budgets per tab are 5 KiB/min after five minutes and 10 MiB/hour after an hour. Browser freezing approximates sleep.
- Sampled browser metrics include LCP, INP, CLS, skeleton visibility, interaction timing, query and script cache hits, and stream delivery gaps. meanPercent averages reported samples. Interaction percentages describe click and key events reaching the next animation frame within 100 ms. They are separate from INP.
