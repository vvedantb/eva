# What's New finds the changelog again

## Before
- What's New was empty: the code looked for "Eva Weekly Changelog", but the automation is "Weekly Changelog".

## After
- The code expects "Weekly Changelog", and that automation can no longer be renamed.

## Decisions
- Changed the code, not the data: renaming back was blocked because the old title was reserved.
