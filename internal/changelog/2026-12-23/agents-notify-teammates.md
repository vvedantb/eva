# Agents can notify teammates

## Before

- An agent asked to "make a session and ask Kezia and Matt to review" had no tool to find or notify a teammate. It wrote their names as plain text and tagged them in Linear, so Eva sent them nothing.
- `list_work_profiles` and `ask_teammate` need the experimental `askTeammates` setting, and they ask a question rather than send someone to a chat.

## After

- New eva MCP tool `notify_teammate`: names or emails, a one-line ask, and a chat (the current one by default).
- It creates a `high` mention, so it pushes, emails in about a minute, gets reminders, and waits in the inbox until the teammate posts in that chat.
- The session prompt tells agents that a name in a reply or a Linear tag notifies nobody in Eva.

## Decisions

- One tool finds and notifies. A name that matches nobody or several people notifies nobody and returns the team list. Rejected: a separate lookup tool, which costs an extra call.
- The notification names the person who wrote the open turn, not the owner of the sandbox token.
- Rejected: parsing `@names` in agent replies, because agents write names for many other reasons.
- Manager Ave does not have the tool.
