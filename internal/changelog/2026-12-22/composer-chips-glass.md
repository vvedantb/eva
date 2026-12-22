# The chips above the composer are glass

## Before
- "View PR", background agents, background processes, "Mark as done" and the skill suggestions were flat grey pills above a glass composer.

## After
- On web, all of them have the composer's lens glass, in light and dark. With the flat surface setting they have the composer's flat fill and a thin border.

## Decisions
- They share `COMPOSER_CHIP_CLASS`, which now builds on the kit's `chatInputContainerClass`.
- Chips inside the composer, and badges in lists, stay flat: glass on glass is hard to read.
