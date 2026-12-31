# Load # rows when someone types #

## Before
- Every message, reply and description box loaded the full list of documents, sessions, projects and tasks when it appeared. Each load read about 444 KB from the database. Almost nobody then used it.

## After
- The list loads on the first `#`, or when the plus menu opens, on web and phone. It is then reused, and refreshed after a minute.
- Until it arrives, the menu shows a spinner instead of "No matches." or "No data to mention". People show at once in the plus menu.
- If the load fails, the spinner ends and the usual empty text shows. After 2 seconds, the next edit, `#` or menu open tries again, with the spinner.
- In the web boxes that send on Enter, Enter waits for the list while the spinner shows, so a half-typed `#` is not sent. Escape closes the menu.

## Decisions
- Web and phone share one hook, `useHashMentionItems`, so both load on the same condition.
- `#` now opens in the preview comment box even when the repo has nothing to list, because the box cannot know that before it asks. The served preview bundle is not rebuilt here, so this starts with its next rebuild.
- happy-dom is a new dev dependency of the web app. The tests render the real boxes and count the requests.
