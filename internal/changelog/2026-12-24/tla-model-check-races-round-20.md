# Three project preview and start-up faults found with TLA-ts model checking, round 20

- A project preview whose first sync failed now catches up on the next one. Eva took the commit of the failed sync as synced, so the retry skipped the install and the migrations and still said "ready" (`syncPreview`).
- A preview sync that cannot read `.eva/config.json` in the sandbox now fails. It used to run no sync commands and say "ready" (`readBranchAppCommands`).
- Startup commands no longer run a second time when Eva cannot read the file that says they already ran. They can reset the sandbox database (`runStartupCommandsDirect`).
