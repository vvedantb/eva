# Preview pins: thread popover beside the pin

- With the drawer closed, a click on a thread pin opens its thread in a 320 × 440 px popover beside the pin (right, or left when it does not fit), on web and direct links. The arrows step through the page's open threads; Back opens the drawer list; Escape, close or (direct link) an outside press closes it.
- With the drawer open, a pin click still opens the thread in the drawer. Placement is shared in `previewThreadPopoverBox`; the pin-open frame message now carries the pin box.
- The phone opens the preview in the system browser, so a tap there opens the same injected popover. Script: 94.83 KiB gzipped of the 95 KiB budget.
- Eva web preview (#125): the popover takes focus when it opens, so Escape closes it after a pin click. A click into the page, or a press anywhere outside it, also closes it. Presses in its mention list or image viewer do not.
