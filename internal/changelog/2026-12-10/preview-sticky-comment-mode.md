# The C shortcut keeps Select element on

- Pressing C (the "Select element in preview" shortcut) now turns on a mode that stays on after each comment is sent. The person clicks an element, comments, and clicks the next element with no extra key press.
- Pressing C again, or Esc with no element selected, turns it off.
- The toolbar Select element button and the Comments drawer button keep the one-shot behaviour: off after one comment.
- One rule, `nextPreviewSelectMode` in `@eva/shared/previewComments` (`off` / `once` / `sticky`), drives Eva's preview and the injected direct-link script. The page now sends `{ action: "select", event }` so Eva applies the same rule.
- The toolbar button shows as pressed in both modes, as before.
- The shortcut shows the toolbar notice "Comment mode on · C to stop" (with the person's own key) or "Comment mode off", in Eva's preview and on a direct link. The buttons show no notice. Eva sends it to the page with a new `eva-preview-toolbar-notice` message, because the toolbar lives in the page. The copy is in `PREVIEW_COMMENTS_COPY`.
