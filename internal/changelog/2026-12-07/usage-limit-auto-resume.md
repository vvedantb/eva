# Usage-limit card can resume the chat at reset

- The usage-limit recovery card has "Resume at reset", as in t3code. It queues "Continue where you left off." on the same model and account.
- The existing queue hold (`findUsageLimitHold`) keeps that message until just after the reset, then sends it and wakes a sleeping sandbox.
- While armed, the card says "Resumes in …" and the button is "Cancel auto-resume", which removes the queued message.
- The button shows only while the server holds the queue for that credential. No new backend state: the queued message is the flag.
- Web and phone share the prompt, labels and lookup in `@eva/shared/usageLimitRecovery`.
