# Sandbox credential gateway

EVA sends placeholders to the sandbox for OPENAI_API_KEY, ANTHROPIC_API_KEY and AI_GATEWAY_API_KEY. The Vercel sandbox firewall adds the corresponding repo or team key to matching HTTPS inference requests. VERCEL_TOKEN and EVA_DEPLOY_KEY stay on the backend.

The gateway covers selected POST paths on api.openai.com, api.anthropic.com and ai-gateway.vercel.sh. OpenAI supports responses, chat completions, embeddings and image generation. Anthropic supports messages and token counting. Vercel supports the listed inference routes in credentialGateway.ts. Other paths, custom provider hosts, seed-only variables and linked repo files receive no real key. Scripts that need direct credentials or management access must move that work to the backend.

Start a new sandbox after saving or rotating credentials. Existing processes and old snapshots can retain prior values. Rotate exposed keys and rebuild affected snapshots. The gateway does not cap spending or prevent sandbox code using approved routes. Other API keys, CLI logins, Git and database credentials are outside this change.
