# Phone Documents: one flat list of every app's documents, as on the web

## Before
- The phone Documents tab showed one app's documents at a time, behind a repo picker (`RepoSection`).

## After
- The tab shows every app's documents in one list, most recently updated first (`DocsSection`, loaded per app with `usePerAppRows`). PR recaps stay hidden, as before.
- Each row starts with its app's logo (`AppMark`), as on the web. Project document rows (`ProjectDocuments`) are unchanged.
- Long-press actions (open source chat, delete) are unchanged.
