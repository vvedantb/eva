# Documents and Testing Arena: one flat list, a pinned "New" button, and no Test all

## Before
- The Documents and Testing Arena rails grouped documents by app (`DocsRepoGroup`, `TestingArenaRepoGroup`). Each app group had its own action: "+" (new document) on Documents, "Test all documents" on Testing Arena.
- Each row showed the last updated time on the right.

## After
- Both rails show one list of every app's documents, most recently updated first (`DocsSidebarList`). Each row starts with its app's logo. Documents still hides PR recaps and keeps the right-click menu (open source chat, delete).
- The Documents rail has the pinned "New" button that Sessions and Projects use (`SidebarPanelPinned`, `pinnedSection`). It opens `CreateDocumentDialog`, which holds the title, PRD upload and paste, and an app picker. The dialog opens on the last picked app (`useLastPickedApp`).
- The last updated time moved from the row into the row's hover card.
- "Test all documents" is gone. Tests still start per document on the Testing Arena page.
