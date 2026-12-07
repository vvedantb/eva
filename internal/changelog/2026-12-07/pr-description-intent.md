# PR description reads the chat

- The generated PR description now sees what the user asked for in the chat and the chat's Log, not only the diff.
- Its "not asked for" check now has real input in sessions. Before, a session's Intent was only the Eva footer.
- With no requests and no Log, the Intent is empty, so the check is skipped instead of guessed.
