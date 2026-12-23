# Comment on a page while its modal is open

## Before
- In a new-tab preview, an open modal on the page blocked scrolling in the comments drawer.
- A press in the drawer or on the Eva toolbar closed the modal, and the modal took keyboard focus back from the reply box.

## After
- The drawer, comment card, thread popover, toolbar and pins work while a page modal stays open.
- Escape in the comments UI closes one layer at a time (menu, thread, drawer) and leaves the page's modal open.
- A press on the page outside the modal still closes it, and the page's own `onBlur` handlers still run.

## Research
- Radix modals listen on `document` for presses, focus and scrolls. Eva's shadow roots look like "outside" to them.
- Checked with the shipped bundles against Radix Dialog 1.1 and 1.3, before and after.

## Decisions
- `isolatePreviewOverlays` stops overlay events at `<html>`, one step below `document`, so one function covers every overlay.
- Eva's own outside-press listeners moved to `<html>`. The comments UI build patches Radix for this and fails if Radix changes.
- When focus moves into an overlay, the page sees no destination. Stopping the event instead could skip `onBlur` handlers.
- Escape is caught on `window` and sent again inside the shadow root only, because Radix on the page hears `document` capture first. Select mode still gets it first.
- The drawer takes focus when its view changes, so the next Escape does not fall through to the page.
- Both bundles install it: the toolbar exists before the drawer loads, and an older proxy still gets it with the drawer.

## Follow-ups
- Modals that listen in the capture phase, and native `<dialog>` modals, are not covered.
