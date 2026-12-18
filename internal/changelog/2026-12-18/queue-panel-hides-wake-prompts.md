# Queued panel hides automatic wake prompts

- `queuedMessages.listByParent` leaves out "[project-update]" wake rows (`isProjectUpdate`, the check that hides them in the chat). The "N Queued" panel on web and phone, its count and the queue guards no longer include them. The rows still run as turns.
