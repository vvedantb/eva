set -e
deployed=
if [ "$VERCEL_ENV" = production ] && [ -n "$CONVEX_DEPLOY_KEY" ]; then
  (cd ../../packages/backend && pnpm exec convex deploy -y)
  deployed=$(date +%s)
fi
# Vercel's VITE_VERCEL_* values change on every deploy. Vite would write them
# into the bundle, renaming unchanged chunks.
for name in $(env | sed -n 's/^\(VITE_VERCEL_[A-Z0-9_]*\)=.*/\1/p'); do
  unset "$name"
done
vite build
if [ -n "$deployed" ]; then
  timeout -s KILL 60 node ../../packages/backend/scripts/startup/database.mjs --deployment "$deployed" || echo "Performance sample unavailable"
fi
