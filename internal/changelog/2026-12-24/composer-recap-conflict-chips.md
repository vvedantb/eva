# Recap chat and Resolve conflicts are chips above the chat box

## Before

- "Recap chat" and "Resolve Conflicts" sat in the chat's ⋯ menu.
- "Resolve Conflicts" showed on every idle, in-progress session, with or without conflicts. The phone did not have it.

## After

- Both are chips above the chat box, on web and phone.
- "Resolve conflicts" shows only while the chat's open primary PR conflicts with its base (`prHasConflicts`).

## Decisions

- The chip reads the PR overview every 60 seconds, because GitHub sends no event when a PR starts to conflict.
- Rejected: the PR watch's `conflicting` flag, because only watched PRs have it.
