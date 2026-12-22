# Show sandbox startup steps on shared preview links

- A `/p/...` preview link that wakes a stopped sandbox now lists the live startup steps, then "Waiting for the dev server...", instead of a static "Opening preview...".
- `sandboxWake.getWakeTarget` returns the session id, so the page reads the session's startup activity.
- Polling starts after 1.5 s, so a warm sandbox opens with no extra queries.
