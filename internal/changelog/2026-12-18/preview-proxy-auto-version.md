# Preview proxy relaunches itself after every proxy change

- Cause: #2139 changed the sandbox preview proxy but kept `SCRIPT_VERSION = "stream-v56"`, so proxies started before the deploy kept running. #2147 fixed the empty new-tab comments drawer that followed; a proxy that cached the pre-#2139 comment UI still called the removed HTTP `thread`, `reply` and `people` ops until its sandbox restarted.
- `SCRIPT_VERSION` is now a hash of `PROXY_HASH` and the scripts the proxy serves. Any proxy change relaunches running proxies on the next preview load, which also drops a cached old comment UI. No more hand bumps.
- A valid grant on a GET now re-sets the session and comments cookies even over a live session, so reloading the Eva link replaces a stale comments token instead of waiting up to 1 hour for it to expire.
- `previewGrantRedirect.test.ts` reads the exported `SCRIPT_VERSION` instead of matching the source text.
