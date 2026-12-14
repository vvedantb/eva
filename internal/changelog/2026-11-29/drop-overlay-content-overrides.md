# Popover and hover card use the package classes

- Dropped the `content` class override for Popover and HoverCard in `evaUiConfig`. The surface is now opaque (was 95% with a 12 px blur) and gains the package's 1.5 px inner highlight. Size and corner radius are unchanged
- DropdownMenu and ContextMenu keep their override: without it a menu taller than the window is clipped on desktop, because the package caps the height on mobile only
- Tooltip keeps its override: the package default has larger text and tighter padding
