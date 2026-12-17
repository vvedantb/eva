# Select element shortcut opens the preview toolbar

- Pressing the Select element shortcut (`c` by default) now opens a collapsed Eva toolbar in the preview, so the select state and its notice can be seen. It works in Eva's Preview tab and on a direct link.
- `mountToolbar` returns `open()`; the handle click and `open()` share `setExpanded`, which keeps the mark in place and saves the state.
- No layout shift: the collapsed disc and the open pill are both 40px tall. The toolbar is anchored by its right edge (stored as `right`/`top`), so the Eva mark and the close X share one center and the tools slide in to the left (`grid-template-columns` reveal, 200ms; off with reduced motion).
