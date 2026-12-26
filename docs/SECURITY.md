# Eva security architecture

Checked against the code on 26 December 2026. To report a vulnerability, follow the policy in the root [`SECURITY.md`](../SECURITY.md) (email hi@vedantb.com). Do not open a public issue.

Paths below are in `packages/backend/convex/` unless stated.

## Authentication and access

Clerk signs users in. `functions.ts` builds `authQuery`, `authMutation` and `authAction` with `createAuthFunctions` from `@vvedantb/server`. They resolve the caller to a Convex user (`requireCurrentUserId`) and apply the maintenance gate. The `internalAuth*` variants skip that gate.

Authentication does not grant access to a record. Each handler must also check access.

| Check | Rule |
| --- | --- |
| `userCanAccessRepo`, `hasRepoAccess`, `getRepoWithAccess` | The user connected the repository, or belongs to its team |
| `getActionRepoWithAccess` | The same rule, for actions |
| `assertActionSandboxAccess` | Repository access, and the sandbox is bound to that repository |

## MCP

[`mcp-security.md`](./mcp-security.md) holds the detail for the Model Context Protocol (MCP) server.

- Clients send a Clerk bearer token, or a sandbox token (`mcp-internal`, HS256, signed with `MCP_INTERNAL_SECRET`).
- Every tool checks the user's access to the repository. A sandbox token narrows access to its `scopedRepoId`.
- Sandbox token checks are not cached. A token fails on the first request after its session ends.
- A Clerk JWT is checked locally, so it stays valid until it expires.

## Sandboxes

Sandboxes are Vercel Sandboxes with IPv4 only.

[`sandbox-snapshot-lifecycle.md`](./sandbox-snapshot-lifecycle.md) sets the lifecycle:

- Snapshots of a persistent sandbox do not expire while its owner is alive.
- Archived sessions and finished quick tasks have their sandbox and snapshots deleted after a 48-hour grace period.
- Idle pause is on by default. A leak sweep stops running sandboxes whose owners are all closed and idle.

### Network policy

`_sandbox/networkPolicy.ts` applies an egress allowlist only when `EVA_SANDBOX_EGRESS` is set and has an entry for `*` or the repository. Without one, Eva sets no network policy.

When it applies, the list includes GitHub, package registries, `api.anthropic.com`, `api.openai.com`, `chatgpt.com`, `ai-gateway.vercel.sh`, the Convex deployment and any configured hosts. It denies private, link-local and carrier-grade NAT ranges.

## GitHub and pull requests

- Sandboxes get GitHub App installation tokens through `getInstallationTokenAction` and `mintSandboxGitToken`, scoped to a repository.
- A read-only sandbox identity gets a token with read access to contents and metadata only.
- An installation token can read public repositories outside its installation. Use `resolveInstallationRepo` (`_github/helpers.ts`) to confirm membership.
- A webhook attaches a PR only to a matching repository, and never from a fork. See [`pull-requests.md`](./pull-requests.md).

## Secrets

- `encryption.ts` encrypts environment variables and provider tokens with AES-256-GCM (`enc:` prefix). `decryptValue` returns a value without the prefix unchanged.
- Never print environment values. List names only: `grep -oE '^[A-Z][A-Z0-9_]*=' <file>`. Do not use `cut`, because multi-line keys leak.

## Production data and deployment

- Do not write production data unless the user asks for that change.
- Every push to `main` deploys production Convex through the Vercel production build.
- Never run `convex codegen` in automation. It uploads to the linked deployment.

## AI model calls

Two kinds of traffic use different credentials.

| Caller | Route | Credential |
| --- | --- | --- |
| Eva's Convex backend: titles, recaps, drafts, Jev evaluation, dictation tokens | Vercel AI Gateway | Eva's `AI_GATEWAY_API_KEY` |
| Agent CLIs in a sandbox | Provider hosts, such as those in the allowlist above | The user's own provider credentials |

- Use the gateway for new Eva model features. Model ids take the form `provider/model`, such as `openai/gpt-6-luna` (`textGen.ts`).
- Text generation passes `FLEX_GATEWAY_PROVIDER_OPTIONS`. Jev requests zero data retention.
- The browser receives a short-lived dictation token, never the gateway key.
- One exception: the usage-limit check (`usageLimitsActions.ts`) calls `api.anthropic.com` from the backend with the user's own token.
