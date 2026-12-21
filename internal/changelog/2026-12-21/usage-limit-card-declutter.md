# Calmer usage-limit recovery card

- A usage-limit error in the chat no longer shows its own "Retry" (web inline button, phone inline button and menu item). The same account would fail again; the recovery card below handles retry (`hasInlineRetry` in `@eva/shared`).
- Card title is one line: "{Account}'s account is out of usage". The provider is dropped because the error just above names it.
- The right-side hint "Retry on another account — same model and reasoning" is gone. A short "Retry now on" label sits above the account rows instead.
- "Cancel auto-resume" / "Resume at reset" is a ghost button, so it no longer competes with the rows.
- Account rows drop "No usage reading yet" and the repeated "Retry here" text. Each row ends in a muted arrow.
- Same changes on web and phone.
