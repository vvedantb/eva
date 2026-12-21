# Coordinator sandboxes never serve an app preview URL

- `previewUrl` refuses app ports for coordinator sessions, by owner rather than published ports.
- Closes the gap for coordinator sandboxes created before 18 Dec 2026, which still publish the app port.
