# New-tab preview comments work again on running sandboxes

- Cause: #2139 changed the sandbox preview proxy (the comments cookie now carries the Convex `cloud` URL) but kept `SCRIPT_VERSION = "stream-v56"`. Proxies started before the deploy kept running, wrote cookies without `cloud`, and the new comment UI then had no Convex connection: a direct link (new tab) showed no comments. The embedded Preview tab was not affected.
- `SCRIPT_VERSION` is now a hash of `PROXY_HASH` and the scripts the proxy serves, so any proxy change relaunches running proxies on the next preview load. No more hand bumps.
- A valid grant on a GET now re-sets the session and comments cookies even over a live session, so reloading the Eva link replaces a stale comments token instead of waiting up to 1 hour for it to expire.
- `previewGrantRedirect.test.ts` reads the exported `SCRIPT_VERSION` instead of matching the source text.
