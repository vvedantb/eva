# Web: opening the Sessions Finished group no longer crashes

- The Finished group (#1829) rendered session rows without a `SharedLayoutNav` parent, so `SharedLayoutNavSurface` threw on open.
- The group now wraps its rows in `SharedLayoutNav` (`global-sessions-finished`), so the hover and active pill slides like the other groups.
- Every other `SharedLayoutNavSurface` user already has a nav parent. Phone is not affected (web-only component).
