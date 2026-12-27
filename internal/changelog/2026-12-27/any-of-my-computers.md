# Share new chats between your computers

## Before

- A person had to pick one computer for each chat.
- A computer took any number of chats, so a build could run out of memory.

## After

- The New dialog has "Any of my computers", on web and phone. Eva starts the chat on the online computer with the least load.
- A switch in Settings → Computers makes that the default.
- A full computer is greyed out. When none has room, "Any of my computers" is greyed out too, and the dialog shows Cloud.

## Decisions

- A computer is full when a new chat (2 GB) would leave less than 3 GB for one build. Eva takes the larger of the memory in use and 2 GB for each awake chat: a quiet chat can start work again. In a test, a chat with a local Convex server used about 2.3 GB.
- The number of chats is live, because Eva starts them itself. The memory in use comes with the heartbeat, every 25 seconds. A report does not hold a chat that started just before it, so Eva adds 2 GB for each of those. So chats that start together still spread out.
- A computer without awake chats is never full, so an old laptop with little memory can still run one.
- Load is the larger of the memory share and the CPU. A share, not free GB, so that a small computer gets work beside a big one.
- `claimComputer` picks in the same transaction that creates the chat. When the last room went a moment before, the chat goes to the cloud, as the dialog would show.
- A picked "My folder" stays on its full computer, because the folder is only there.
- `defaultComputerId` holds a computer or "any". `computers.defaultChoice` replaces `isDefault` on each row.
