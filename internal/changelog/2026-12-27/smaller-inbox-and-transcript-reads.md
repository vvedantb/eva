# Smaller Inbox, chat and document reads

- Inbox keeps visible repository IDs and waiting email summaries together. Changes to membership, account identity or repository visibility revoke that record immediately. Inbox checks access directly while it refreshes.
- Completed project tasks no longer cause Inbox to load old questions. Open questions and exhausted retries remain visible.
- New replies and a limited batch of recent replies keep large activity logs outside the transcript. Expanding a turn still loads the original steps and output.
- The Documents list on web and mobile skips pull request recaps and sibling apps when reading each repository.
- Project status lists count completed tasks as they change, so each refresh only needs open task records. Older projects keep the full calculation until their counts are ready.
