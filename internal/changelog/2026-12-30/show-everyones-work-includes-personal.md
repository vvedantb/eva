# "Show everyone's work" shows personal work too

## Before
- The option left out teammates' personal sessions and projects. New work starts as personal, so most of a teammate's work was missing.

## After
- The Work list on web and phone shows teammates' started personal sessions and their personal projects when the option is on.
- The Board, search and the `#` picker still leave them out.

## Decisions
- A chat on a teammate's computer stays hidden, because only its owner may open it.
- Teammates' unstarted sessions stay out: To Do holds only your own.
- A separate query, `sessions.listEveryone`, serves the option, so the default list reads no more than before.
