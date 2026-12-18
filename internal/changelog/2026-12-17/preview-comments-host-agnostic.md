# Preview comment UI no longer depends on the Preview tab

- The comment card, drawer, popover and thread move to `apps/web/src/lib/components/previewComments/`. They take a `PreviewBox` (with `scale`) and `repoId`, not the iframe or `useRepo()`, so a direct-link bundle can mount them over the page.
- Popups portal into `usePortalTarget()` (default `document.body`), so a shadow root can hold them. `MentionEditor` uses it too.
- `ReplyComposer` has its own file and a `repoId` prop. Its field comes from `ReplyMentionInputProvider`: the chat thread and the Preview tab give `CommentMentionInput` (people and `#` data); without it, `PeopleMentionInput` (people only, no router). Not at the app root: that put 67 KiB gzip into the first load.
- The Preview tab mounts them through `HostedPreviewComments` (iframe box, drawer size, toolbar inset). No visible change; `pnpm preview:parity` still passes.
