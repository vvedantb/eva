# Usage-limit card shows actions only

- A usage-limit error in the chat no longer shows its own "Retry" (web inline button, phone inline button and menu item). The same account would fail again; the recovery card below handles retry (`hasInlineRetry` in `@eva/shared`).
- The red error is the record of what happened. The recovery card no longer repeats it: no warning icon, no "out of usage" title (`usageLimitRecoveryTitle` deleted).
- The card starts with one muted line, "Resumes at 16:00 UTC" or "Resets in …", with "Cancel auto-resume" / "Resume at reset" as a ghost button beside it.
- A short "Retry now on" label sits above the account rows. It replaces "Retry on another account — same model and reasoning".
- Account rows drop "No usage reading yet" and the repeated "Retry here" text. Each row ends in a muted arrow.
- Same changes on web and phone.
