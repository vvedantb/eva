# Sessions and Projects lists: Unread section

## Before

- An unread session or project stayed in its sandbox section (Awake or Asleep) and showed only the unread dot.

## After

- Status grouping has a new "Unread" section, on web and phone. The order is now Needs you, Unread, Working, Awake, Asleep.
- A row goes in the first section that fits, checked in this order: Needs you, Working, Unread, then the sandbox. A running turn stays in Working even when it has unread messages.
- Web sidebar: an unread chat that you open stays in Unread until you open another chat (or leave it). This applies to replies you watch too. Opening a chat marks it read, so without this rule its row would move under your cursor (`useOpenChatUnread`).
- The phone uses the live state (`liveUnread`), because its list is hidden while a chat is open.
- Shared rule: `listSection` takes `unread`. `sessionListSection` and `projectListSection` take `unread`, and `sessionListSections` takes an `UnreadOf`.

## Decisions

- Unread is not part of Needs you. Needs you still means only that Eva is blocked on your answer, as in the Inbox, the badges and the favicon count.
