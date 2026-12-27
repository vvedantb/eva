# Repos are always usable by other sandboxes

## Before
- Repository settings had a "Usable by other sandboxes" toggle, on by default. Off blocked other sandboxes from cloning and pushing that repo.

## After
- The toggle is gone on web and mobile. A sandbox can use every connected, visible repo that its owner can access in Eva.
- The `sandboxReadExcluded` field, its `updateConfig` argument and the check in `listReadableSiblingRepos` are deleted.

## Research
- No production `githubRepos` row had the field set (0 of 17 on 2026-12-27).

## Decisions
- The field is dropped with no data migration, because production has no saved value to clear.

## Follow-ups
- Another Eva install with a saved value must clear it before it deploys this schema.
