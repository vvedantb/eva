# Sidebar and Board scroll fades

## Before
- The Sessions sidebar's "New" button and the Board row sat inside the `scroll-fade` area, so they faded once the list scrolled.
- Board columns faded at the top, and the board faded at the left, whenever they were scrolled even a few pixels.

## After
- Sessions and Projects sidebars pin "New", Board and Timeline above the scroll area (`SidebarPanelPinned`), so they never fade.
- Board columns fade only at the bottom, and the board fades only at the right, on both the Sessions and Projects boards.
- New `scroll-fade-end` and `scroll-fade-x-end` classes in `globals.css` give the trailing fade alone.

## Research
- At scroll 0, measured top and left fades were 0px at 1920px and 430px wide; they showed only after a scroll.
- Columns restore their last scroll position, so a column can open slightly scrolled and show the top fade.

## Decisions
- Remove the leading fades on the Board rather than reset column scroll, because restored scroll is useful and the top fade looked wrong.
- Add the trailing-only classes in the app, reusing the UI package's keyframes, instead of changing the shared package.
