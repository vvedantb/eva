# Direct preview links: live comments over Convex

- The comment drawer, threads and mention list on a direct sandbox link now subscribe to Convex over a websocket. Changes from other people show in about a second; the 3 s poll and the refresh after a send are gone.
- `TokenConvexClient` maps the UI's calls to new public `…ByToken` functions in `previewComments.ts`. Each verifies the comment token with WebCrypto (`_auth/previewCommentsToken.ts`) and stays inside the token's one chat. No new Convex auth provider: 29 functions only check that an identity exists, so a page-readable token must not become one.
- Resolve now checks that the comment is in the token's chat, on both the Convex and HTTP paths. The HTTP API keeps only `list`, `send`, `upload` and `resolve`, for the injected script.
- The grant and the proxy cookie carry the Convex cloud URL. A sandbox proxy started before this deploy has no cloud URL, so its link shows copy-only until the sandbox restarts.
