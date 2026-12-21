# Preview toolbar: primary active state, typing works in comments

## Before
- An active toolbar tool (Select element, Comments, Freeze, Sketch) used `bg-secondary`, which was nearly the same tone as the bar, so you could not tell if it was on.
- In a new-tab preview, the previewed app's single-key shortcuts (for example "p") fired while typing in the comments drawer, because key events leaving the drawer's shadow root are retargeted to its host `<div>`.

## After
- Active tools use `bg-primary text-primary-foreground` (`readPreviewToolbarTheme` probe and the direct-link fallback palette). Focus outlines on tools and pins use `--primary`; the comment-count badge has a ring in the bar colour so it stays readable on an active button.
- The comments UI host (`previewCommentsEmbed/main.tsx`) stops `keydown`/`keypress`/`keyup` from bubbling into the page when they come from an input, textarea or contenteditable. Window capture-phase listeners in the app can still see them.
