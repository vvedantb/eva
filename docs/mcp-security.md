# MCP Server Security

The Eva MCP server runs in Convex (`packages/backend/convex/mcp/`). `POST /mcp` is the endpoint.

## Authentication

Clerk is the OAuth 2.0 authorization server. Eva does not register clients, show a consent screen or issue tokens.

1. A client reads `/.well-known/oauth-protected-resource`. It lists Clerk as the authorization server.
2. `/.well-known/oauth-authorization-server` proxies Clerk metadata for older clients.
3. The client registers, authorizes and gets tokens from Clerk, with PKCE.
4. The client sends the Clerk token as `Authorization: Bearer <token>` to `/mcp`.
5. A missing or invalid token gets `401` with a `WWW-Authenticate` header that points to the resource metadata.

Eva accepts two kinds of bearer token:

| Token                                  | Issuer                                | Check                                                                | Scope                                          |
| -------------------------------------- | ------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------- |
| Clerk JWT access token                 | Clerk                                 | `authenticateClerkBearer` checks signature, issuer and expiry locally | The user                                       |
| Clerk opaque token                     | Clerk                                 | `authenticateClerkBearer` falls back to `verifyAccessToken`          | The user                                       |
| Sandbox (`aud: mcp-internal`)          | Eva, HS256 with `MCP_INTERNAL_SECRET` | `authenticateMcpToken` checks the signature, the claims and that the session is still open | The user, plus `scopedRepoId`, entity and chat |

`authenticateMcpToken` checks `isInternalToken` first. It checks a sandbox token inside the HTTP action, with no Node action, on every request. No result is cached, so a token stops working on the first request after its session ends. A sandbox token that fails gets the same check again in `verifyAccessToken`, because Node's base64 decoder is more lenient, and then Clerk's check. It never reaches the Clerk JWT path. A Clerk JWT that fails the local check is not retried with Clerk.

Eva no longer signs `mcp-oauth` tokens. Every MCP client had to sign in again when this change shipped.

## Security Measures

### Per-User Data Scoping

Every MCP tool resolves the Clerk user ID to a Convex user, then checks that the user can access the repo before it returns data. A sandbox token narrows access further to its `scopedRepoId`.

`/api/mcp/env-vars` in `http.ts` runs `checkRepoAccessForUser` before it returns credentials.

### Secret Separation

| Secret                 | Purpose                                               |
| ---------------------- | ----------------------------------------------------- |
| `MCP_INTERNAL_SECRET`  | Signs and checks sandbox (`mcp-internal`) tokens      |
| `CLERK_SECRET_KEY`     | Lets Eva verify Clerk tokens                          |

Sandbox signing (`SANDBOX_JWT_*`, `/.well-known/openid-configuration`, `/.well-known/jwks.json`) is separate and unchanged.

### Code Injection Defense

Tools that put user input into Convex query code (`get_document`, `count_table`) use `JSON.stringify()`, not string concatenation.

### Stored Secrets

`encryption.ts` seals env vars and provider tokens with AES-256-GCM through WebCrypto, so Node actions and HTTP actions share one implementation. The connector gateway decrypts only the token and env keys of the connector in the request. Refresh tokens are read in Node only (`_connectors/oauth.ts`).

## Environment Variables (Convex)

| Variable                  | Purpose                                                                       |
| ------------------------- | ----------------------------------------------------------------------------- |
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk issuer for OAuth metadata and local JWT verify (falls back to `CLERK_FRONTEND_API_URL`) |
| `CLERK_SECRET_KEY`        | Clerk opaque-token verification                                               |
| `CLERK_PUBLISHABLE_KEY`   | Clerk opaque-token verification (`authenticateRequest` needs it with the secret key) |
| `MCP_INTERNAL_SECRET`     | Sandbox token signing and checking                                            |
| `EVA_DEPLOY_KEY`          | Auth for `/api/mcp/env-vars`                                                  |
| `WEB_APP_URL`             | `resource_documentation` in the protected resource metadata                   |

`MCP_JWT_SECRET` and `MCP_BOOTSTRAP_SECRET` are no longer read. Remove them from Convex env when convenient. MCP tools read Eva's own database through typed internal queries, not `run_test_function` with an admin key.

## Known Limitations

- **JWT revocation**: A Clerk JWT stays valid until it expires, because Eva checks it locally and does not call Clerk.
- **Unused tables**: `mcpTokenCache`, `mcpAuthCodes` and `mcpClientRegistrations` were drained by data migrations and removed from the schema.
