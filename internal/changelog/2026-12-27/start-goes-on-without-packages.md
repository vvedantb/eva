# A failed package install no longer stops a chat's start

Eva installs an app's Node packages before it runs the app's startup commands. Some apps need another Node version, which their startup commands install. For them Eva's own install fails. A snapshot build only warned about that, but a chat that started from a clone stopped there: Eva deleted its sandbox while the chat stayed open with an agent that never answered. On a person's own computer this hit the first chat of such an app.

- The start now goes on after a failed install (`attemptInstall` in `_sandbox_runtime/git.ts`), also when a chat updates the packages of a snapshot.
- After the startup commands, Eva warns with the install error only when no later command installed the packages (`openInstallError`).
