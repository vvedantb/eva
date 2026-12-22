# Settings → Experimental shows every flag again

- #1704 moved the flag list into `@eva/shared/experimentalFlags` but kept only 2 of the 21 flags. The other 19 are back, in their old groups (Appearance, Composer, Notifications, Agent, Git and pull requests), on web and phone.
- `EXPERIMENTAL_FLAG_GROUPS` is now built with `listEveryFlag`: a backend flag key missing from the list fails `tsc`, so a flag cannot drop off the page silently again.
