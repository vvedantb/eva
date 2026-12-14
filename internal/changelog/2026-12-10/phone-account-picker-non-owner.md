# Phone account picker shows the owner's accounts to every chat member

- Root cause: the phone hid every account row in a project or quick-task chat when the viewer was not its owner (`accountOwnerId` from `chats.get`), so a teammate saw only Team. Web has no such gate, and `sessionChats.setProviderAccountId` lets anyone with repo access pick from the owner's pool.
- Seen in a project owned by the teammate who shared the Claude account; projects the person owns were not affected.
- `chats.get` no longer returns `accountOwnerId`, and the phone gate is gone. Installed APKs treat a missing `accountOwnerId` as "may change", so the backend deploy fixes them without a new APK.
