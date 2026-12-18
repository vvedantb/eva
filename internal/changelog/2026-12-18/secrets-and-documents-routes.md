# Env Variables is now Secrets; the docs route is now documents

- Settings page, sidebar item, team tab and phone page are named "Secrets". Routes: `/settings/secrets/$scope` (web and phone) and team tab `secrets`.
- Doc routes moved from `/docs` to `/documents` (global and per repo). The visible "Docs" labels stay.
- Old `/docs/...`, `/settings/env-variables/...` and team `env` links redirect to the new routes. Link parsers in `@eva/shared` accept both `/docs/<numId>` and `/documents/<numId>`.
- Backend link builders (`webAppUrl`, `chatSelfTools`, notifications, spotlight) use the new paths.
