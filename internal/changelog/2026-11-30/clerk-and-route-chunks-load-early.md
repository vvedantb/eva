# Clerk and route chunks load in parallel with the app bundle

- `vite/originHints.ts` adds `<script async data-clerk-js-script>` and `<script async data-clerk-ui-script>` tags to the HTML. Before, `ClerkProvider` requested Clerk JS and then Clerk UI only after the app bundle ran. The Clerk loader reuses a tag with these markers, so each file still downloads once. The URLs and attributes come from `@clerk/react/internal`, so they match what the SDK requests.
- `main.tsx` loads the current URL's route chunks while Clerk loads, if the last visit was signed in. The router mounts only after Clerk resolves, so those chunks used to start after it.
- Measured on a local production build over HTTP/2, signed in on `/home`, 40 ms latency and 2x CPU throttle, median of 7 runs: cold home-ready 1346 ms to 962 ms, refresh home-ready 829 ms to 752 ms. First paint of the loading screen is about 60 ms later on a cold load, because the Clerk scripts share the network with the app bundle.
- A `<link rel="preload">` for the Clerk scripts was slower (cold home-ready 1125 ms), so the tags stay as scripts.
