# Chats on a computer have no fixed size, and Windows gets its disk space back

- A chat on a person's computer had at most 4 processors and 8 GB of memory. Now it can use all processors but one, and 80% of the memory, while the others are quiet. When several chats work, Linux gives each the same time. A chat that exists gets the new limits at its next start.
- `create` and `restore` in the computer protocol have no size any more. The app's sandbox size counts only in the cloud.
- On Windows, the disk of Eva's Linux is one file that never got smaller, so a deleted chat freed no space for Windows. When more than 20 GB of the file is free and no chat is awake, the connector asks `keep-running.ps1` to stop that Linux, run `wsl --manage Eva --compact` and start it again (`computer-runner/diskFile.ts`). It does this at most once a week from the size of the file, and needs WSL 3.0.1 or later, which the set-up installs.
- The connector also updates `keep-running.ps1` now, as it did with Eva's scripts inside that Linux. The new one loads at the next sign-in to Windows.
