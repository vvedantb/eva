# Six more races found with TLA-ts model checking

- Every caller of `sandbox.stopSandbox` now says why it stops the VM (`_sandbox/stopGuard.ts`), and the reason is checked again just before the VM goes down. Before, the leak sweep, a failed start or the PR description job could stop a sandbox someone had just restarted.
- A start that was replaced by a newer one no longer posts "Sandbox startup unfinished" in the newer one, or marks its services as ready too early.
- A resume clears `sandboxSetupPending` after its checkout. Before, a first start that died mid-setup left the flag on, and chat turns in that session were never claimed.
- Cancelling an automation run while its VM is being created or prepared deletes that VM. Before, nothing recorded the VM yet, so it kept running.
- Only one check of a watched PR runs at a time (`watch.checkingSince`), so one CI failure wakes the agent once.
- Custom tabs poll once at a time after you hide and show them, so they wait the full two minutes before the error.
