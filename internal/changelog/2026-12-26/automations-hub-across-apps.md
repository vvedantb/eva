# The Automations Hub covers every app

## Before

- The Hub lived inside each app and showed one app at a time.

## After

- The Hub is `/automations`, with the app filter. With All apps, a card names the apps that have it and Install asks which app. Web and phone.
- A new button under New automation opens it. Old per-app links redirect.

## Decisions

- Uninstall needs one app picked, so it cannot remove the wrong app's copy. Rejected: keeping one app at a time with no All apps.
