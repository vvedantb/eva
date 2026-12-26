# Switch between Evalucom and Personal on the phone

## Before

- One APK reached one backend, set at build time.

## After

- Settings has "Environment": Evalucom (default, from the build env) or Personal (`eva.projectv.uk`). Each keeps its own sign-in.
- Signed-out and startup-failure screens in Personal offer "Switch to Evalucom".

## Decisions

- A switch remounts the providers, then reloads the JS app. A remount alone leaves the old Clerk instance refreshing about every 43 seconds, and it writes into the new environment's token cache (`@clerk/expo` 4.16.0, checked 26 December 2026).
- Token caches ignore `clearToken`: Clerk calls it on the target environment's cache when the publishable key changes.
- The old Convex client closes after the remount, so unmounting providers can still clear auth on it.

## Follow-ups

- Pushes from the environment that is not active still arrive, and a tap opens the link in the active one.
- Check on a device: sign in to both, switch each way, wait two minutes in each, restart. Also switch after opening the app from a link.
- The Personal Clerk instance needs the Native API on and `eva://sso-callback` allowed.
