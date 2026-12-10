# Vercel, Axiom and Supabase connectors

- New connectors, off by default per app: Vercel (`mcp.vercel.com`, scope `team/project`), Axiom (`mcp.axiom.co/mcp`) and Supabase (`mcp.supabase.com/mcp`, scope `project_ref`).
- Vercel and Axiom sign in with Eva's client metadata document, so they need no new secrets. Supabase needs an OAuth app: set `SUPABASE_CLIENT_ID` and `SUPABASE_CLIENT_SECRET` in Convex env, or put a `SUPABASE_ACCESS_TOKEN` in team or repo env.
- All three are read-only until the app turns on "Allow writes". Vercel and Axiom go through `readOnlyMcpProxy`; Supabase gets `read_only=true` on its URL.
- The proxy also passes a short per-connector list of read tools that the server does not mark `readOnlyHint` (Axiom `queryDataset` and `queryMetrics`; known Vercel read tools as a fallback).
- A failed OIDC userinfo lookup no longer blocks sign-in; the account label is left empty.
