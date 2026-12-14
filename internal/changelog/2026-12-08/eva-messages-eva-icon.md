# Eva messages show the Eva icon and name

- Messages Eva sends to a coordinator (task reports, wake-up turns, agent updates) show the Eva mark and "Eva" above plain text, with no bubble, on web and phone.
- `isEvaMessage` in `@eva/shared` (`teammateMessages.ts`) owns the rule, so both apps agree.
- Grouped "Messages from" lines still collapse runs; the expanded rows use the new layout.
