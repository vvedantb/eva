# Project chats: one person and Eva is a normal chat again

- The @Eva-only rule in a project's coordinator chat now applies only once more than one person has posted there. With one person and Eva, every message from that person wakes Eva, as before #1980. Threads are unchanged.
- One "a person posted" test, `chatPosterId` in `@eva/shared`, drives both the Eva name row (`hasMultiplePeople`) and the wake rule. It now also skips rows with a `systemSender`.
- The server reads stored facts: `sessionChats.posterIds` holds the first two people who posted in the main chat, set where a person's row is inserted. `projectChatStage` turns them (plus the author) into `oneOnOne` or `group`; the web optimistic paint reads the same chat fields.
- Deploy step: run `npx convex run dataMigrations:backfillChatPosters --prod` once. Until it runs, an old project chat counts as one person, so every message there wakes Eva.
