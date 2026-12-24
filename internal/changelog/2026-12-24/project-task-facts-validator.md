# Project pages load again

- `sessions.listByProject` failed for every project with sessions after the four-column Board shipped: the new `waitsOnPerson` fact was missing from its return validator.
- `projectTaskFactsValidator` now has to list every key of `ProjectTaskFacts`, so a missing one fails the typecheck.
