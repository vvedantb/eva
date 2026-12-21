# Team connectors drop the old on/off flag

- `migrations:dropTeamConnectorEnabled` ran on prod on 17 December 2026 and changed 2 teams.
- `enabled` is gone from `teamConnectorSettingValidator`, and the migration is deleted.
