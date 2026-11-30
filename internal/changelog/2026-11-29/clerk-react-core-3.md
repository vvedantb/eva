# Web moves to Clerk Core 3

- `apps/web` now uses `@clerk/react` ^6 in place of `@clerk/clerk-react`, so it shares one Clerk context with `@vvedantb/ui` 0.77
- This fixes the home page error "useAuth can only be used within the ClerkProvider"
- `agent-callback` uses `useSignIn` from `@clerk/react/legacy`, which keeps the ticket sign-in flow
