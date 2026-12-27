# Manager Ave can start chats on the user's own computer, and cloud chats cannot reach them

## Before

- Only the New dialog could pick a computer. Manager Ave could not start a chat there.
- A teammate's message in a shared cloud chat could make its agent read, message or stop the owner's chats on a computer. The agent keeps the token of the person who started it (`_sandbox_runtime/helpers.ts`), and the tools checked only that person's access.
- A teammate with access to the app that Manager Ave runs in could open another person's Manager Ave by its number.

## After

- `launch_session` has a new input, `computer`: the name or id of one of the user's own computers. An unknown name gets an error with the names to choose from. An offline or full computer gets an error too, because the New dialog greys it out.
- Manager Ave, the user's own MCP clients and the agents in chats on the user's computer can use it. They can also see and message those chats.
- For an agent in a cloud chat, the chats on a computer and Manager Ave do not exist: not in a list, and not by id, number or pull request.
- Only its owner can open a Manager Ave.

## Decisions

- One rule, `isPrivateSession`: a chat on a computer and a Manager Ave are private. Only a private session may reach private sessions and computers (`mcp/privateChats.ts`).
- The rule does not look at who wrote the message. A teammate can also open the terminal of a cloud chat and use the token there during the owner's turn.
- The check on ids wraps every tool in one place (`withoutPrivateChats`), so a new tool gets it too. It reads the parsed input, because a script in `execute` can write an id in another way.
- `sandboxHeal.canReach` replaces `isBoundToRepo` and `ownsSandbox`: one question for "may this person drive this sandbox".
- A program in a sandbox can no longer pick a computer with the sandbox's own token (`claimComputer`).
- Known limit: the sandbox's own token (`CONVEX_TOKEN`) still acts as its owner in Eva's normal functions, as before. A teammate who takes it out of a shared sandbox can read what the owner can read.
- Known limit: Manager Ave reads reports from shared chats and answers from teammates. Their text cannot open the computer, but it could persuade Ave, as it could for any other work that Ave starts.
- The page Sandbox status no longer lists another person's Manager Ave. It still sleeps by itself.
