# Add your own computer with one command

## Before

- You had to install Docker yourself, name the computer, and paste a long `docker run` line.
- On Windows, that meant Docker Desktop: 8 GB of memory, a licence screen and a window of its own.
- The page showed nothing until the connector ran. A failed install gave no sign in Eva.
- Remove left the chats' containers, networks and images on the computer.
- In a "My folder" chat on a Windows drive, Git refused every command of the agent ("dubious ownership").

## After

- Settings > Computers > Add computer shows one command for Windows and one for macOS or Linux, on web and phone. There is no name to enter.
- The command installs what is missing, takes the computer's own name, and shows each step in Eva until the computer is online. A failure shows its reason in the terminal and in Eva.
- The computer starts Eva by itself after a restart (on Windows, after sign-in). While it is plugged in, it does not go to sleep, also with its lid closed.
- Git works in a "My folder" chat on a Windows drive.
- Remove deletes everything of Eva from the computer, also when the computer was offline at that moment. The dialog says that work that is not pushed is lost.

## Decisions

- Windows gets Docker Engine in a private WSL distribution named Eva (Alpine), not Docker Desktop. `wsl --unregister Eva` then deletes every trace at once.
- The set-up first tries what is there, and asks for administrator rights only to install WSL. A needed restart continues by itself after sign-in.
- A clean-up starts only when Eva names the computer as removed (`removedComputers`), and it deletes only the chats with that computer's label. A lost network, or a token that Eva does not know, never deletes anything. The connector then tells the computer to undo the set-up, through a file in the mounted `/eva` folder.
- The command does not replace a connector that links the same computer to another row or person. It says to remove that one first.
- Sleep is held off by a running process, not by a changed power plan. On Windows, only the lid action is a setting, and Remove puts the old value back.
- macOS still needs Docker Desktop. The command opens its page and continues when Docker runs.
- `.github/workflows/computer-setup.yml` runs the real set-up and removal on Windows and Linux machines, without WSL and Docker at the start. It runs only when the set-up changes.
- A computer whose set-up never came to an end disappears after one day, because the command is shown once. A step without news for 20 minutes shows as stopped.
