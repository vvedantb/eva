# Phone Settings: Personalisation, Sandboxes, Sandbox status and Experimental

- The phone Settings screen lists the web Settings panel's pages as rows, in the web's "You" order (`SETTINGS_PAGES`): Personalisation, Sandboxes, Sandbox status and Experimental, each a stack screen with the web's sections and copy.
- Personalisation: role preset (tap to pick, tap again to clear; "View preset prompt"), the work profile with the `askTeammates` flag, and custom instructions with Save. Sandboxes: idle pause mode and grace minutes, daily auto-stop and its HH:MM stop time in the phone's timezone. Sandbox status: awake sandboxes, who kept each awake and when it turns off; a tap opens it.
- Shared: the Experimental flag list moves to `@eva/shared/experimentalFlags` (`EXPERIMENTAL_FLAG_GROUPS`, `searchExperimentalFlags`), and the awake-sandbox lines to `@eva/shared/sandboxAwake`; the web pages read both. `sandboxIdlePause.listAwakeSandboxes` also returns each row's `repoId`, so the phone can open it.
- `SettingsSwitch` replaces the three hand-styled switches on the phone Settings screen.
