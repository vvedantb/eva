# Publish recovers from a detached HEAD

- When an agent detaches HEAD (for example `git checkout origin/main` to read code), the next publish switches the sandbox back to the chat branch.
- It switches only when the tree is clean and no commit sits outside a branch. Otherwise it still refuses, and the error now says what to save first.
- Before, every later turn failed with "Failed to publish session branch" (carepulse-ts project 12).
