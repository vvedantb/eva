# Preview comments in chat: clean bubble, chips, screenshot

- A preview comment's bubble shows only the note; the `[Annotated <el> on /path]` suffix is hidden. The stored text is unchanged, so the agent still sees it. One parser: `previewCommentDisplay` in `@eva/shared/previewAnnotationDisplay` (web and phone).
- Under the bubble: a page chip, an element chip, then the comment's screenshot and attachments as chat thumbs with the lightbox (`previewCommentAttachments`).
- `messages.listByParent` and `messages.listReplies` resolve `annotation.snapshot` to `annotationSnapshotUrl`; `listReplies` now resolves attachments and captures too (one `withMessageUrls`).
- Web: the page chip opens the surface's Preview tab at that page (`SandboxSurfaceProviders.onShowPreview`, `previewCommentPage.ts`). Phone: it opens the preview wake page at that path in the browser.
- Sessions, quick tasks, project Eva and task chats, and reply threads; web and phone.
