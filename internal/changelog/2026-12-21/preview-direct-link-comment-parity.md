# Direct-link preview comments match the Preview tab

## Before

- In a direct-link preview, the thread reply box offered only people and @Eva, with no `#` mentions of docs, sessions, projects or quick tasks.
- Reading a thread there did not mark it read: `threads.readState` stayed loading and `threads.markRead` did nothing.
- The Select element shortcut was always `C`, in the key handler, the toolbar label and the drawer tooltip, even when the user had rebound it.

## After

- The direct-link reply box uses `EmbedMentionInput`: people, @Eva and the token chat's repo `#` items, with hover cards. A chip opens its Eva page in a new tab.
- New token queries in `previewComments`: `mentionDataByToken`, `mentionEntityByToken`, `threadReadStateByToken` and `markThreadReadByToken`. `TokenConvexClient` maps `mentions.listData`, `mentions.getEntity`, `threads.readState` and `threads.markRead` to them.
- The `/preview-comments/list` response now carries `selectShortcut` (`selectShortcutForUser`). The page script parses it with `@tanstack/hotkeys` for the key, the toolbar label and the mode notice, and passes it to the comment UI (`PreviewCommentsUi.setSelectShortcut`) for the drawer tooltip.
- Shared helpers: `threadReadState` (`_messages/threadParticipants.ts`), `homeRepoMentionItems` and `readableEntity` (`_mentions/listData.ts`), and `dataMentionPath` (`apps/web/src/lib/dataMentionPath.ts`).

## Decisions

- Direct-link `#` mentions are limited to the token chat's repo, and there is no other-repo search. The previewed page's scripts can read the token, so it must not reach the user's other repos.
- Doc viewer tab constants moved to `lib/docViewerTabs.ts`. Importing `search-params` added about 100 KiB gzip to the comments UI, which would have put it over its 300 KiB budget. The bundle is now 297 KiB gzip.
- The shortcut is used once the first comment list arrives. Until then, the page uses the default `C`.

## Follow-ups

- The comments UI is now 3 KiB under its budget. The next feature in it needs a trim first.
