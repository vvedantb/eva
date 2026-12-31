# The agent of a cloned chat waits for its branch

A chat that starts from a clone, and not from a snapshot, let its agent begin while Eva still cloned the repo and installed the packages. The agent then saw the base branch, or half a clone. Such an agent now waits until the chat's branch is checked out, as in a chat from a snapshot (`markSetupPending` in `_sandbox_runtime/sessions.ts`).
