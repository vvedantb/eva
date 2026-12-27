# The first chat on a computer waits for the app's data

Before, the first chat of an app on a person's computer started from a plain clone. The app's data and its settings come from the `seed` commands, and those run only when the computer prepares its copy. So in that first chat the database was empty, the backend functions did not deploy and nobody could sign in.

- The first chat of an app with `seed` commands now waits for that copy (`computerSnapshots.holdFirstChat`, called by `sessionSandboxStartupWorkflow`). The preparation starts at once, also while other agents work on the computer.
- The chat shows "Preparing … on …. Only the first chat waits for this". Its message runs by itself afterwards.
- A chat does not wait when the app has no `seed` commands, when the preparation failed, or after 45 minutes. It then clones, as before.
- The 20-minute limit of a start does not count this wait (`expireStuckStart`, `renewStart`).
