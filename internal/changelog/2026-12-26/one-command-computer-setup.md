# Add your own computer with one command

## Before

- You had to install Docker yourself, name the computer, and paste a long `docker run` line.
- On Windows, that meant Docker Desktop: 8 GB of memory, a licence screen and a window of its own.
- The page showed nothing until the connector ran. A failed install gave no sign in Eva.
- Remove left the chats' containers, networks and images on the computer.

## After

- Settings > Computers > Add computer shows one command for Windows and one for macOS or Linux, on web and phone. There is no name to enter.
- The command installs what is missing, takes the computer's own name, and shows each step in Eva until the computer is online. A failure shows its reason in the terminal and in Eva.
- The computer starts Eva by itself after a restart (on Windows, after sign-in). While it is plugged in, it does not go to sleep, also with its lid closed.
- Remove deletes everything of Eva from the computer, also when the computer was offline at that moment. The dialog says that work that is not pushed is lost.

## Decisions

- Windows gets Docker Engine in a private WSL distribution named Eva (Alpine), not Docker Desktop. `wsl --unregister Eva` then deletes every trace at once.
- The set-up first tries what is there, and asks for administrator rights only to install WSL. A needed restart continues by itself after sign-in.
- The connector itself tells the computer to undo the set-up, through a file in the mounted `/eva` folder. A lost network can never start a clean-up.
- Sleep is held off by a running process, not by a changed power plan. Only the lid action is a setting, and Remove puts the old value back.
- macOS still needs Docker Desktop. The command opens its page and continues when Docker runs.
- `.github/workflows/computer-setup.yml` runs the real set-up and removal on Windows and Linux machines, without WSL and Docker at the start. It runs only when the set-up changes.
- A computer whose command nobody ran disappears after one day, because the command is shown once.
