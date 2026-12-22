# Subscribers move to a header bell

## Before
- The session Task tab had a Subscribers block: a Subscribe / Subscribed button, an avatar stack and a user-plus picker (web), and a Subscribers field group (phone).
- The session header read `<app logo> <app> / <title>`, and the whole line opened the session switcher.

## After
- A bell in the session header, left of the More menu, is filled when you follow the task and outline when you do not. Its menu lists "You" first, then the other users under "Subscribers". On the phone the bell sits in the chat header and opens a sheet.
- The Subscribers block is gone from the Task tab on web and phone.
- `taskSubscriptionView` in `@eva/shared/taskDetail` derives the menu for both apps.
- The session header reads `Sessions › <title>` like projects. "Sessions" opens the board filtered to the repo (`?app=<repoId>`); only the title opens the switcher.
- The backend does not change: auto-subscribe and status / PR notifications work as before.
