# Documents and Testing Arena: "Show chat documents" option; Reviews rows drop the app name

## Before
- Documents and Testing Arena listed every document, including those a session, quick task or project wrote. Neither had an options menu.
- Reviews rows showed the app name before the PR number, next to the app logo, so the second line overflowed.

## After
- Documents and Testing Arena have an options menu with "Show chat documents" (`DocsSidebarOptionsMenu`, saved per section in localStorage). It is on by default in Documents and off in Testing Arena, so Testing Arena lists documents made by hand or uploaded, which are the specs worth testing.
- Reviews rows drop the app name. The app logo shows the name on hover, like document and automation rows.
