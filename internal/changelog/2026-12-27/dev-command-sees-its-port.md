# A dev command sees the port that Eva gives it

Eva runs an app on an inner port and puts its preview guard on port 3000. It set `PORT` only as a prefix of the dev command, and a shell does not use a prefix to fill in `${PORT}` in that same command. So a command such as `manage.py runserver 0.0.0.0:${PORT:-3000}` took port 3000 itself. The preview then had no guard, and Eva said that it was not ready.

The Console script now exports `PORT` before it runs the command (`_pty/launchDevServerInConsole.ts`).
