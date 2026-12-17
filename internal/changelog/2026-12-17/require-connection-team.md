# Every sign-in now belongs to a team

- `migrations:movePersonalConnectionsToTeams` ran on prod on 17 December 2026. It moved 0 sign-ins and deleted 1.
- `connectedAccounts.teamId` is now required, and the migration is deleted.
