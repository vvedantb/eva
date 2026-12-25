# The sandbox file list loads when you open it

## Before
- Every session, project and project task page fetched the full file list as soon as its sandbox ran. That was 2,602 calls and 754 MB in 30 days, and no file was opened.

## After
- The list loads when the Files tab or file search opens. Hover or focus on the Files tab starts the load early.
- The first open of file search shows "Loading files…" and then fills in.
- Retry after a failed load shows the loading state instead of the old error.

## Decisions
- The load is one state machine in `sandboxFileListStore.ts`, shared by key, so hover, focus and open share one request.
- A stop, a new sandbox or a new repo drops the answer to a request in flight. A loaded list is kept, as before.
- The project page no longer lists its own sandbox: it has no Files tab. It now preloads the list of the selected task.
