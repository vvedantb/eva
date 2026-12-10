# Eva reply header and one grouped update row

- The coordinator's own replies show the Eva mark and "Eva" above plain text, on web and phone. Wake-up and report rows keep their system lines (this reverts the look from #1865).
- `findSystemLineGroups` now builds one run from sends, task reports and project updates. A run with any report or update shows one row ("Messaged … · Messages from … · 2 project updates · View").
- `taskRefsLabel` in `@eva/shared` names a single task with its title ("#46 Initials avatars"). The number chip beside it is gone.
