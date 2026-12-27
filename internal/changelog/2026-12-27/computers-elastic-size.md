# Chats on a computer have no fixed size, and Windows gets its disk space back

- A chat on a person's computer had at most 4 processors and 8 GB of memory. Now it can use all processors but one, and 80% of the memory, while the others are quiet. When several chats work, Linux gives each the same time. A chat that exists gets the new limits at its next start.
- The app's sandbox size counts only in the cloud. Eva still sends it to a computer, for a connector that could not update.
- When the memory ends, Linux ends a program in a new chat before Docker or the connector.
- On Windows, the disk of Eva's Linux is one file that never got smaller, so a deleted chat freed no space for Windows. When more than 20 GB of the file is free and no chat is awake, the connector asks `keep-running.ps1` to stop that Linux, run `wsl --manage Eva --compact` and start it again (`computer-runner/diskFile.ts`). It needs WSL 3.0.1 or later, which the set-up installs. When the try fails, the next one is after a week, at a new start of that Linux.
- The connector also updates `keep-running.ps1` now, as it did with Eva's scripts inside that Linux. The new one loads at the next sign-in to Windows.
- The build benchmark in CI failed on `main` and on many branches, each time for a build that took 100 ms longer on a busy runner. It measures seven builds now, and only 250 ms more than the base counts (`scripts/startup/report.mjs`).
