# Start Clerk and Convex in parallel

- Returning users connect to Convex while Clerk restores the session. Authentication starts above the router, and protected content still waits for confirmation.
- Load Clerk UI on demand. Keep Clerk JS and the Clerk and Convex connection hints in the initial HTML.
- Add browser performance marks for Clerk readiness, Convex connection and authenticated access.
