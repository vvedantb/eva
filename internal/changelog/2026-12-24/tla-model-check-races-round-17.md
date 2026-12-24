# Four more faults found with TLA-ts model checking, rounds 17 and 18

- A sandbox start that dies after the session opened no longer builds a second sandbox when it runs again. The automatic retry did not know about the first one, so it replaced it under a running agent and the uncommitted work was lost (`prepareSessionSandboxInternal`).
- A snapshot build whose seed script is killed, for example when memory runs out, now fails at the next check. It used to show as running for up to 50 minutes, because the check found its own command and took it for the script (`pollSeedRun`).
- Stopping the code editor no longer reports a failure after it worked. The stop command also ended its own shell (`toggleCodeServer`).
- "Recap chat" works again when the last recap was never finished. The unfinished one used to block every new request until the chat was reopened (`requestFull`).
