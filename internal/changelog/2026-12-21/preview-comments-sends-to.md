# Preview comments drawer names the chat that gets the comments

- The drawer shows "Sends to <chat title>" under its title, linked to that chat. Two previews of the same app can belong to different chats (a project and a session); this tells them apart.
- `previewComments.links` (and `linksByToken`) return `chatTitle`.
- Phone: no change. Its comments sheet opens from inside the chat, so the line would repeat it.
- Comments bundle back under budget (397 → 303 KiB gzip): `commentOrderSchema` pulled zod (444 KiB raw) into it. Shared `parseCommentOrder` replaces it on web; the phone keeps a zod schema of its own.
- When the bundle goes over budget, the build now lists its largest packages.
