# Scroll fades only at the bottom or right

## Before
- The Sessions sidebar's "New" button and the Board row sat inside the `scroll-fade` area, so they faded once the list scrolled.
- Board columns faded at the top, and the board faded at the left, whenever they were scrolled even a few pixels.
- Every `scroll-fade` area in the app had the same leading fade, and nothing stopped new ones.

## After
- Sessions and Projects sidebars pin "New", Board and Timeline above the scroll area (`SidebarPanelPinned`).
- Every scroll area in the web app fades only at the bottom (`scroll-fade-end`) or the right (`scroll-fade-x-end`), from `@vvedantb/ui` 0.106.5 (`scroll-fade.css`).
- The lint rule `eva/no-leading-scroll-fade` fails on `scroll-fade` or `scroll-fade-x` in `apps/web/src`.
- `pnpm test` now runs the oxlint plugin tests (`test:oxlint-plugin`); before, they never ran.

## Research
- At scroll 0, measured top and left fades were 0px at 1920px and 430px wide; they showed only after a scroll.
- Board columns restore their last scroll position, so a column can open slightly scrolled and show the top fade.
- `@vvedantb/ui` components do not add `scroll-fade` themselves; only app class names do, so a lint on class strings covers every use.

## Decisions
- Remove the leading fade app-wide, not only on the Board, because the leading fade dims headers and controls wherever it appears.
- Use a lint rule rather than a rendered test, because the cause is a class name and a lint catches it at commit time in every file.
- Add the trailing-only classes to `@vvedantb/ui` (0.106.5), not the app, so other V apps can use them.

## Follow-ups
- Long logs and chat panes no longer show a top fade when scrolled; the scrollbar is now the only sign of content above.
- The lint does not read `.css` files, so an `@apply scroll-fade` there would not be caught.
