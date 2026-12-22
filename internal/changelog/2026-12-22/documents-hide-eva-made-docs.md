# Documents hides the docs Eva makes by itself

## Before
- The Documents list mixed chat documents with every project's automatic summary and old "Planning interview" docs.

## After
- `isListedDoc` (`@eva/shared/docList`) decides what the list shows: people's own docs and the docs a chat wrote. PR recaps and project docs with no author stay out.
- Web (`DocsSidebarList`) and phone (`DocsSection`) both use it.
- A project's summary still shows in that project's Documents tab.
