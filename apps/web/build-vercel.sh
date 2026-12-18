set -e
deployed=
if [ "$VERCEL_ENV" = production ] && [ -n "$CONVEX_DEPLOY_KEY" ]; then
  (cd ../../packages/backend && pnpm exec convex deploy -y)
  deployed=$(date +%s)
fi
vite build
if [ -n "$deployed" ]; then
  node ../../packages/backend/scripts/startup/database.mjs --deployment "$deployed" || echo "Performance sample unavailable"
fi
