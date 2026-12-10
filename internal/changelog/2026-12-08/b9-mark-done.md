# B9: sessions finish only when someone marks them done

- Sessions no longer archive on their own. When the last live PR of a session merges or closes, the owner still gets one inbox item ("PR #N merged — "title""), which now asks them to mark the session done. The session and its sandbox stay live; the idle pause still applies.
- The "Disable auto-archive" experimental flag is gone (`disableAutoArchive`), with its checks on PR merges and on Done or Cancelled quick tasks.
- Archive on a session is now Mark as Done (`sessions.markDone`), on web and phone, in the row menu, the header menu, the tab strip and the phone swipe. It stops the sandbox and starts the 48-hour delete. It no longer closes open PRs. The task record becomes Done, or Cancelled when the session has no PR or its PR closed (`finishedSessionTaskStatus`). The toast's Undo reopens it.
- `sessions.unarchive` is `sessions.reopen`; `chats.archive`, `sessions.archive`, `mobile.archiveSession` and `sessions.listFinished` are removed.
- A live session whose PRs are all merged or closed shows a "PR merged" (or "PR closed") bar above the composer with Mark as Done, on web and phone.
- A done session is no longer read-only. A new message reopens it (`reopenDoneSession`): it is live again, and its record goes back to In progress or Code review.
- The Sessions list's Finished group is gone on web and phone, and so is the "Finished" status group: a live session with a merged or closed PR groups as Idle.
- Quick tasks keep their automatic Done on merge.

Migration, once after the backend deploy: `npx convex run dataMigrations:run '{fn: "dataMigrations:dropDisableAutoArchive"}' --prod`
