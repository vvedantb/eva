# Phone Settings: App and Snapshots, as the web

- Settings gains App and Snapshots beside Env Variables and Usage, in the web App tab's order, each with its app picker.
- App: Identity (display name, logo upload or remove), Instructions (the app's system prompt), Commands (`.eva/config.json` on GitHub, or Set up with Eva).
- Snapshots: Configuration (cron schedule, manual allowed; branch and scheduled rebuilds; commands; Delete Config), Status (Rebuild Now, Cancel Build, base Image and seeded snapshot) and Builds (history; a tap shows error, seeded apps and logs).
- Shared: `@eva/shared/snapshotStatus` (build status, seeded count, duration), now read by the web too. The phone cron field takes `allowManual`.
