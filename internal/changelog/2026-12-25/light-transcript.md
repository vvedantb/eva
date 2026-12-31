# Chats open with far less data

- A finished turn now loads without its steps. "Worked for …" fetches them when you open it; on the web, pointing at the line starts the fetch early.
- While the steps load, the line shimmers (web) or shows a spinner (phone), then opens once with everything in place. If you are offline, it opens when the connection returns.
- A chat loads its newest messages once. Before, it loaded the same messages twice.
- On a device whose clock is over a minute fast, the messages on screen stay there when new ones arrive.
- A question answered by a chat message keeps its answer when you open the turn.
- The agent panel shows a spinner while its steps load.
- Phone apps from before this change show no steps, or only agent rows, on finished turns until they update.
