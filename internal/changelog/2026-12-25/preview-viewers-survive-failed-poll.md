# One failed request no longer hides the people in a preview

- Before: one failed viewers request in a new-tab preview cleared the avatars and cursors for up to 10 seconds, even with people still there.
- After: they clear only after three failed requests in a row (about 30 seconds), so an expired link still clears.
- A request that works resets the count.
