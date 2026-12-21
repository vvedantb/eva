# Top and left scroll fades come back once you scroll

## Before
- #2202 swapped every `scroll-fade` and `scroll-fade-x` in the web app for the trailing-only classes, so lists never faded at the top or left, even after a scroll.
- The lint rule `eva/no-leading-scroll-fade` banned the two-sided classes.

## After
- Lists and boards use `scroll-fade` and `scroll-fade-x` again: no fade at rest, a top or left fade once scrolled down or right.
- "New", Board and Timeline stay pinned above the sidebar scroll area (`SidebarPanelPinned`), so they never fade.
- The lint rule and its test are removed.

## Follow-ups
- A Board column that reopens at a saved scroll position shows the top fade, because there is content above it.
