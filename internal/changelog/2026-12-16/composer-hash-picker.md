# Composer pickers split: @ for people, # for data, / for skills

- On web and phone, `@` lists only teammates and Eva. A new `#` picker lists docs, sessions, quick tasks and projects. `/` stays for skills.
- `#` opens only at the start or after a space, so `abc#1` and URLs stay text. `#64` puts the task or session with that number first.
- A `#` pick writes a `#Label` chip; sent messages show it as a data chip. Older messages with data `@` chips still render.
- Only `@` chips count as mentions of people, so `#` picks never notify or quiet a chat.
- Placeholders now say "# for data".
