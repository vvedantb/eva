# The login guard of a preview starts together with the app

An app whose port is 3000 listens on another port in a sandbox, because Eva's preview proxy has port 3000. The proxy asks each visitor for an Eva login. It started only when a person opened the preview.

- An agent that started the dev server and then asked `http://localhost:3000` got no answer until a person opened the preview. Eva's own instructions tell agents to do that. In one check this took 477 seconds, and the app itself needed about 25.
- An app that ignores `PORT` and takes port 3000 itself was open to everyone with its address, until the first preview.

Eva now starts the proxy just before the dev server (`guardAppPort` in `_sandbox_runtime/previewGuard.ts`, called by `launchPreviewDevServer`). A program that has port 3000 already keeps it until a preview opens, as before. When the proxy cannot start, the app still starts.
