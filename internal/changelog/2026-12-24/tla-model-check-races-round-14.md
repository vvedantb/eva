# Three more faults found with TLA-ts model checking, rounds 14 and 15

- A sandbox start that dies just after the session opens no longer holds the session back. Its messages waited and its preview was not repaired until the next start; the 20-minute start timer now ends that wait (`sandboxError`).
- A snapshot build whose Vercel credentials stop working part-way now ends with its error. The clean-up step used to fail too, so the build showed as running, blocked a new manual build for 30 minutes and lost its automatic retry (`deleteSeedPrepSandbox`).
- Restoring the workspace of a session with several repos now holds the agent back until the last repo can finish. The hold was always 3 minutes, so on a slow restore the agent could start on half-restored files (`beginRestore`).
