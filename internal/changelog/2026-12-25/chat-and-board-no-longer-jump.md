# The chat and the board no longer jump

- When a new turn starts in a chat, the messages above it stay in place. Before, Eva rebuilt the previous turn's messages each time, and the browser counted a large layout shift.
- Opening an app's address (`/owner/repo`) or an old quick task link shows the side panel at once. Before, the page moved 264 px when the redirect to the board finished.

Measured on a production build with local data: layout shift at the start of a turn went from 0.196 to 0.000, and on the redirect from 0.175 to 0.001.
