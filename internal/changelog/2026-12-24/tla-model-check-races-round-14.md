# Two more faults found with TLA-ts model checking, round 14

- A sandbox start that dies just after the session opens no longer holds the session back. Its messages waited and its preview was not repaired until the next start; the 20-minute start timer now ends that wait (`sandboxError`).
- A snapshot build whose Vercel credentials stop working part-way now ends with its error. The clean-up step used to fail too, so the build showed as running, blocked a new manual build for 30 minutes and lost its automatic retry (`deleteSeedPrepSandbox`).
