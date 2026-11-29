# Popover, hover card and menu content use the package classes

- Dropped the `content` and `subContent` class overrides for Popover, HoverCard, DropdownMenu and ContextMenu in `evaUiConfig`. Eva keeps the menu row classes, delays, collision padding and portal settings
- Checked against the 0.77.0 defaults at 1280 px and 390 px: PSNR 59 to 75 dB, so the renders match
- Tooltip keeps its override: the package default has larger text and tighter padding
