# Live computer cards

## Before

- Sandbox status did not say on which computer a chat runs.
- The Computers page showed a fixed "16 GB" and nothing about use. It did not show which chats run on a computer.
- Remove was a red button beside Rename.

## After

- Sandbox status shows the computer's name after the kind of chat. It reads the name live, so a rename shows at once.
- Each computer has a status dot, "Online · 2 sandboxes running", CPU, RAM of the total, Docker's disk use, when it was last seen, and the version of eva-runner with "up to date", "update waiting" or "update failed".
- The running sandboxes open to a list. Each one links to its chat and has a button to stop it. The button is off while the agent works.
- One menu holds Rename, Make default and Remove. Remove asks first and shows a command that cleans the computer when it cannot reach Eva.
- A default computer is new: the New dialog starts on it while it is online, and in the cloud when it is not.
- The phone has the same.

## Decisions

- The heartbeat carries the numbers, every 25 seconds. `usage` and `connectorVersion` are optional, because a connector that did not update yet does not send them.
- CPU and RAM come from `/proc`, which shows the whole Linux that Docker runs in. That is the WSL limit on Windows.
- Docker walks every file of the chats to find its disk use (0.9 s for 300,000 files), so the connector asks every 10 minutes and no heartbeat waits for it.
- The person's row holds the default computer, so two defaults cannot exist.
- The uninstall command removes every Eva from the computer. It touches only names and labels that Eva gives. The set-up workflow runs it on Windows, Linux and macOS.
- "Update failed" means that the newest eva-runner failed its trial there, and the last good one runs.
