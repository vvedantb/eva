# Lint: ban awaited reads in route loaders

- Add the `eva/no-async-route-loader` oxlint rule, set to error. It flags `async` and `await` directly inside a route `loader` or `beforeLoad`, because a hover preload waits for every loader and an awaited read freezes the page.
- Add `scripts/oxlint/no-async-route-loader.test.mjs`. It runs oxlint on a bad and a good loader. Run it with `node --test scripts/oxlint/no-async-route-loader.test.mjs`.
- No route loader breaks the rule today. The rule does not catch a sync loader that returns a promise.
