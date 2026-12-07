# Shared @vvedantb helpers

WHY: Eva kept its own copies of helpers that the `@vvedantb/*` packages now publish. Eva now uses the shared versions.

- Packages: `@vvedantb/ui` 0.90.0, `@vvedantb/native-ui` 0.45.0, `@vvedantb/server` 0.23.0, `@vvedantb/config` 0.22.0.
- Web: the theme provider and toaster use `createThemeProvider`, `neutralThemePreset`, `syncedTheme` and `createThemedToaster`. The account menu is `ClerkSidebarAccountMenu`: Manage account, theme toggle, Sign out.
- Backend: bearer parsing uses `extractBearerToken`, and simple error text uses `errorMessage`.
- Phone: tab screens, the navigation theme, Neutral class variables, SecureStore storage, account theme sync and the Babel config come from `@vvedantb/native-ui` and `@vvedantb/config`.

Architecture: the helpers live in one place, so a fix lands once for every app.
