# Select element shortcut opens the preview toolbar

- Pressing the Select element shortcut (`c` by default) now opens a collapsed Eva toolbar in the preview, so the select state and its notice can be seen. It works in Eva's Preview tab and on a direct link.
- `mountToolbar` returns `open()`; the handle click and `open()` share `setExpanded`, which keeps the mark in place and saves the state.
