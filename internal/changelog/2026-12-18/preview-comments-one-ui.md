# Preview comments: one comment UI for the Preview tab and direct links

- Direct links now load Eva's own React comment card, drawer and thread popover (`/__eva_preview_proxy/comments-ui.js`, 280 KiB gzip, loaded on first use) instead of a hand-written copy.
- The proxy does not carry the bundle. Convex serves it at `/preview-comments/ui.js`; the proxy fetches it once, keeps it in memory and serves it from the page's origin. Proxy upload: 81 KiB gzip (was 94.9).
- `TokenConvexClient` maps the few Convex calls the UI makes to the preview-comments token API, polling every 3 s only while the UI shows comments.
- The UI renders in a shadow root with Tailwind compiled for only the bundled files; Radix portals render into it.
- Deleted the injected `commentCard.ts`, `commentsDrawer.ts`, `mentionList.ts`, `attachmentTray.ts` and `lightbox.ts` (about 1,700 lines).
