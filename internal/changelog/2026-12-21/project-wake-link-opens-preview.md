# Project wake links always open the project preview

- `/p/project/<id>` now resolves server-side to the project preview, never the coordinator's own sandbox.
- Fixes links already sent in chats and any builder that still emits kind `project`.
- Removed the dead owner wake path (`ensureOwned` from a wake link).
