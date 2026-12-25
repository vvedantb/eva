# Terminals stay connected

- Before: every terminal, the preview Console included, showed a spinner for 20 seconds, dropped, and tried again three times. After about 90 seconds it said "Terminal disconnected".
- After: the spinner goes when the shell sends its first output, and the connection stays open.
- Decision: the first output is the sign that the shell is up. The panel used to wait for a "connected" message, but Vercel's protocol has none: the shell sends only its output and an exit message.
- The `terminal` timing sample now records. It had none, because it waited for the same message.
