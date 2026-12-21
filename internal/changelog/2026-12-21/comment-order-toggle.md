# Replies and preview comments can show oldest first

## Before

- The Replies tab listed threads by latest reply, newest first, with no way to change it.
- The preview comments drawer (web) and sheet (phone) listed comments newest first, with no way to change it.
- The PR Summary comments order toggle lived twice, once per app, with its own copy and storage key.

## After

- Replies and preview comments have a "Newest first" / "Oldest first" toggle, on web and phone. It shows when the list has 2 or more items.
- Each list keeps its own order: web saves it in local storage, the phone saves it on the device.
- `@eva/shared/commentOrder` holds the order type, copy and `inCommentOrder`. Each app has one `CommentOrderButton`, which the PR Summary now uses too.
- The PR Summary order on the phone resets once to "Newest first" because its storage name changed.
