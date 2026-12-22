# Phone Settings: an app's Env Variables and Usage

- The Settings screen gains an "App" section (the web panel's App tab): Env Variables and Usage, each with its own app picker.
- Env Variables: Repo and Team tabs; variables in the web's three groups (sandbox, snapshot builds only, excluded), values hidden. A tap reveals and edits a value, moves it to the next mode (as the web toggle) or deletes it; Add variable and Add Seed Variable. Not here from the web: the provider slot cards and bulk import (slot variables show in their group).
- Usage: the web Overview tab: range, spend, cache savings, completions and token totals with their footnotes, and spend by model with each model's share. Not here: the spend chart and the Type and Project ledgers.
- Shared: env var grouping and modes (`@eva/shared/envVars`), time ranges (`@eva/shared/statsRange`, already shared) and the cost, token and share formatters (`@eva/shared/usageFormat`) move out of the web; the web re-exports them.
