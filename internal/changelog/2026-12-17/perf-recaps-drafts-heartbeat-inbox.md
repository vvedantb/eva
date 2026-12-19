# Recaps, drafts, heartbeats and the inbox do less work

- Chat recaps now read only messages and log rows near the recap window, and at most 20 recently active task chats.
- Draft saves wait 300ms after the last keystroke, on web and phone. The server skips a save when the text did not change. This removes most write conflicts on drafts.
- The sandbox sends streaming heartbeats one at a time, so they no longer conflict with each other.
- Project status skips run and question reads for launched and cancelled tasks.
- The inbox builds a task's link and project title only for rows it shows, not for every read row.
