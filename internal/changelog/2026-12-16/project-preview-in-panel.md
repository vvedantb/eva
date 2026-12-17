# Project preview moves into the side panel

## Before

- The project page had a fixed Preview tab in the top tab row, next to Details and Eva (`/projects/P/preview`).

## After

- The top tab row shows Details, Eva and the task tabs only.
- The coordinator's side panel has a Preview tab after Tasks (`/projects/P/eva/preview`). It shows the project branch's preview: Start, status, failed logs with Retry, and the running app.
- The running project preview floats in the mini player when the user leaves it, and the mini player returns to `/projects/P/eva/preview`.
- Old `/projects/P/preview` links redirect to `/projects/P/eva/preview`.
- Phone: the Preview segment keeps its place after Eva, as the first of the panel segments (Preview, Documents, Replies, Routines).

## Decisions

- The panel tab id is `project-preview`, with the URL segment `preview`. Reusing the id `preview` would show the coordinator sandbox's own preview pane and poll its dev server.
- Simple view keeps the project Preview tab, as it keeps every other Preview tab.

## Follow-ups

- MCP `entityPreviewPath` for a project (`/eva/preview`) now opens the project branch preview, not the coordinator sandbox preview.
