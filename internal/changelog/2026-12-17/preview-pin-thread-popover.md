# Preview pins: thread popover beside the pin

- With the comments drawer closed, a click on a posted comment's pin opens its thread in a popover beside the pin: root comment, replies, Resolve, attach, @ mentions and send. Escape, a click outside or a click into the page closes it.
- Eva's web preview draws the popover in React over the iframe; a direct link draws it in the injected script. Both are 360 px wide and at most 480 px tall.
- With the drawer open, a pin click still shows the thread in the drawer. A queued comment's pin still opens the drawer.
- Injected script: 94.92 KiB gzipped of the 95 KiB budget.
- Phone: not built. The app opens previews in the system in-app browser, which has no JS bridge.
