# Phone: Codebases (visible apps, Sync Repos, new apps) and the welcome setup

- Settings → Codebases, the web Codebases page's ⋯ menu: Sync Repos (with the web's confirm), "New apps found" for monorepo apps Eva has not seen (ticked added, unticked added hidden), and Visible Codebases (`githubRepos.toggleHidden`). Hidden apps already leave every phone app list: `githubRepos.list` drops them on the server.
- The web welcome setup on the phone, once for a new user (`auth.getOnboardingStatus` / `completeOnboarding`): How Eva works, Your role, Theme and Updates, in a dialog that cannot be dismissed. The web's Typography step is left out (no font, spacing or radius settings on the phone).
- Shared: the platform sections (`@eva/shared/platformSections`) and the welcome intro and steps (`@eva/shared/welcomeSetup`), read by the web home, the web welcome dialog and the phone. The phone role preset rows (`RolePresetRows`) serve Personalisation and the welcome setup.
