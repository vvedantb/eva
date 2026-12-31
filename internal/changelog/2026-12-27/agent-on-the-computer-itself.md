# An agent can work on a person's computer itself, not on an app

- The app selector of a new session now also lists the person's own computers, under "Computers · no app". The agent then works on that computer, for example to free disk space, with everything that the person can do there. On Windows it has no administrator rights. On Linux its container can become root on the computer, as every program that may use Docker can. A laptop icon shows in place of an app's logo. Web and phone.
- The agent runs in a container on the computer, as in every other chat there. The command `pc` runs its commands on the computer: PowerShell on Windows, bash on Linux (`computer-runner/control.ts`). The connector tries this at each start and reports it. Only a computer that can do it comes into the list; a Mac cannot. It is greyed out while it is offline.
- Each computer that can do it gets one row in `githubRepos` with `computerId` (`_computers/ownApp.ts`). `githubRepos.list` leaves these rows out; `githubRepos.listWithComputers` has them, for their owner only.
- Only the owner in person can start such a chat, write in it, change a waiting message or answer its questions. For any other chat's token and tools, and for Manager Ave, the computer and its chats do not exist, also when that chat is the owner's (`_auth/computerControl.ts`, `mcp/privateChats.ts`).
- These chats get the AI login of the owner's team and no other secret. They have no branch, pull request, preview, project, board card or schedule.
- "Add to Board" no longer shows for a private chat on a computer.
- A prepared copy of an app that an older Eva made on a computer is now made again by itself.
