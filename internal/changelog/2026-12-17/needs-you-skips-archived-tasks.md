# Needs you: archived tasks no longer count

- Root cause: `projectTaskNeedsYou` skipped only cancelled tasks. A launched task (done, PR merged or none) with a stale stop, usage limit or open question still gave a reason.
- So the projects card ("1 task needs you") and the Needs you inbox counted it, but the Tasks tab put it under Archived, with no Needs you row.
- `projectTaskNeedsYou` now returns no reason for a launched or cancelled task, so every surface agrees with the Tasks tab.
- The property test in `projectStatus.property.test.ts` now also checks that the card's `needsYou` list equals the Needs you rows. It fails without this fix.
- Web and phone both read the shared rule.
