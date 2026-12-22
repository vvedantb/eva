# Initials avatars

WHY: People showed as generated faces and, in the rail, as the Clerk photo. One plain initials disc is easier to read and the same on every screen.

- Shared: `userInitials` replaces `getUserInitials`. It takes the first letter of the first and last name parts, one letter for a single name, then the email's first letter, then "?".
- Web: `UserInitials` and the new `InitialsAvatar` (`@eva/shared/user-initials`) draw a `bg-accent-soft` disc with `text-accent-soft-foreground` semibold initials. Assignee, reviewer, subscriber, typing and document presence avatars use it.
- Web rail: `RailAccountMenu` shows the initials disc in place of the Clerk photo. The menu is the same: Manage account, theme, Sign out.
- Phone: the typing bubble and the @mention list use the same `InitialsAvatar`.
- Removed: the `facehash` package from the web app and shared package.

Not changed: GitHub author avatars in pull request views, Eva's own icon, the Chrome extension.

Architecture: one rule and one disc per platform, so a change to the look lands in one file.
