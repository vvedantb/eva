# Smaller project and chat reads

## Before
- The project context meter read every completion for the cost and the latest known model. Even empty artifact lists loaded every task.
- Opening an older conversation brought hidden tool output back into live reads.

## After
- Completions maintain a project meter. Moves and deletions invalidate it immediately. Queries use live logs during a rebuild.
- Project document and artifact lists check only sessions with possible matches. Each session still needs current project membership and user access.
- Reopening a legacy chat moves eligible hidden activity from up to 60 recent replies into separate storage once. Expanding a reply still loads the original.

## Research
- One production project had 1,383 runs across 153 chats. The meter read 786,696 bytes of run data to show one result.
- In 26 recently visited chats, 40 older replies carried about 3.24 million characters of hidden activity.

## Decisions
- Keep incomplete and oversized project backfills on the live query. An incomplete total could hide a cost or a document.
- Limit chat work to 4 MB per batch and leave cold conversations untouched until visited.
