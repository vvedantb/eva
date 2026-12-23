# Four races found with TLA-ts model checking

- Mark as Done keeps the session on `stopping` until its sandbox has stopped. Before, Undo and Start could run while the old stop was pending, and that stop then shut down the restarted sandbox.
- Every session stop carries the start attempt it belongs to (`ownsSandboxStop`). A duplicate or late stop no longer shuts down a restarted sandbox or closes a newer stop early.
- Stop, or a turn that ends on a question, puts a steered message the agent never picked up back in the queue. Before, the row stayed on "Steering…" with no way to send, edit or delete it. A closed sandbox also frees a message its agent took but never confirmed.
- Preview: a new load replaces the one before it, so an old retry can no longer show the previous port.
- Env vars: copying a second value keeps its "Copied" mark for the full 1.5 s.
- Removed `sandbox.archiveSandbox`: on Vercel it only stopped the sandbox a second time.
