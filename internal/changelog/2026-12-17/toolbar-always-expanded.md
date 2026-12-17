# Preview toolbar: always expanded

## Before

- The injected preview toolbar started collapsed as a round Eva mark. A click opened the tools, and an X closed them. The open or closed choice was saved in `localStorage`.
- The Eva mark was also the drag handle.

## After

- The toolbar always shows its tools. The Eva mark, the X, the open and close animation and the saved open or closed choice are gone.
- People drag the toolbar by pressing anywhere on the bar and moving more than 4 px. A plain click on a tool still runs the tool, and a drag never fires one.
- The saved position (`right`, `top`) stays. Old saved values with `expanded` are ignored.
- The phone app has no matching toolbar, so it is unchanged.

## Decisions

- Without the handle, the bar itself is the drag surface. Adding a grip would add a new visible element that nobody asked for.
- `preview:parity` no longer seeds an expanded toolbar, because there is only one state.
- The gzipped proxy upload gets smaller (the mark, the X path and the reveal CSS are gone), so the 95 KiB budget has more room.

## Follow-ups

- Run `pnpm preview:parity` on a machine with `agent-browser` and the dev server.
