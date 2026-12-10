# Phone Settings: Usage ledger and Teams, as the web

- Usage gains the web's Overview | Type | Project views: Type and Project are the completion ledger (`logs.listByRepo`, `logs.listByProject`), searchable by title, with the period's spend and each completion's type, model, time and cost.
- Teams (after Connections): the team list and Create Team; a team page with logo and sidebar background, Members (owners add by email, set owner or member, remove with the web's confirm), Codebases (add or remove repositories; hidden in simple view) and Delete team with the web's confirm.
- Shared: the ledger helpers moved to `@eva/shared/usageLogs` (the web Usage page re-exports them). New phone pieces: `TextEntrySheet` (one-field sheet) and `pickAndUploadImage`.
