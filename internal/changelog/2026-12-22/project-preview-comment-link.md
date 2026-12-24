# Preview comment links open the thread in projects

## Before
- A comment in a project's Preview tab goes to the project's Eva chat. Its Copy link named that chat as `/sessions/N/preview?comment=…`.
- That page only redirects to the project, and the redirect dropped the tab and the query. The link opened the project with no drawer and no thread.

## After
- Copy link gives `/projects/N/preview?comment=…`, which opens the project's Preview tab on the thread.
- Old `/sessions/N/<tab>?…` links to a project's chat or task keep their tab and query, so links already shared work too.

## Architectural
- `previewComments.links` uses `ownedSessionHref`, the same rule as the redirect. `taskHref` does not know coordinator sessions.
- `ownerPageTabHref` in `@eva/shared` puts a session's tab on its owner's page.
