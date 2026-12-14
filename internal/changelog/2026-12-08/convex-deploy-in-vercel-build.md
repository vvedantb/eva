# Convex deploys from the Vercel build

- The evalucom/eva Vercel production build runs `convex deploy` first, then `vite build` (`apps/web/vercel.json` `buildCommand`). A failed deploy fails the build, so the web app never ships ahead of its backend.
- The deploy runs only when `VERCEL_ENV` is `production` and `CONVEX_DEPLOY_KEY` is set. Only evalucom/eva has the key (Production only), so vedantb/eva and previews build the web app alone.
- Removed the CI jobs `convex-changes` and `deploy-convex` and the `convex-prod` tag logic.
- Run migrations by hand after the deploy, as before.
