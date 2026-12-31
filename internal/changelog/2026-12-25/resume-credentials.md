# Faster credential restore on wake

## Before
- Waking a sandbox restored its credentials in six steps, one after another: check the secrets directory, write the secrets file, write the shell file, check the directory again, write three git files, configure git.
- People wait for this before the sandbox shows as ready.

## After
- The directory is checked once, then all five files and the database record are written at the same time, then git is configured. That is three steps.
- With a stubbed sandbox at 172 ms per call (the production median), the restore takes 0.54 s instead of 1.05 s.

## Decisions
- The directory check still finishes before any secret is written, and git is configured only after every write succeeds.
- A failed write still fails the start, so no session is marked ready with half its credentials.
- Sandboxes that hold no repo still get no git credentials.
- Cloning, creating and linking repos still go through `ensureGitCredentialHelper`, which checks the directory itself.
- What is written, where, and its permissions are unchanged.
