# `#` picker: open with no own rows, keep results while typing

- `#` opens on a surface that searches other repos even when the chat's repo has no rows (`enabledTriggers` takes `TriggerExtras` with `hasEmptySkills` and `searchesOtherRepos`; `mentionDraftMenu` passes them through). Web and phone.
- `useOtherRepoMentionData` keeps the last results while the next query loads, so other-repo rows do not blink out on each keystroke.
- `searchOtherRepos` reads 10 rows per kind per repo, down from 20, to halve reads across many repos. Search stays per repo: Convex search filters accept only equality, and one search over every team's titles could return no rows the user can access.
- Lint: merged the duplicate `projectSandboxTabs` import in the project route that failed `pnpm lint` on main.
