# Saved passwords on sandbox previews

Last updated: 2026-12-22

Why the browser never suggests a saved login on a new preview, which fixes were considered, and what was built. Code: [vvedantb/eva#816](https://github.com/vvedantb/eva/pull/816).

## Status

The code is written but not live. It does nothing until a domain is chosen, the Cloudflare Worker is deployed, and both Convex env vars are set. The full loop (save a password on one preview, see it suggested on another) has not been tested, because it needs a real domain.

## Requirement

The browser's own password manager must suggest a login saved on an earlier preview. Eva must not store the password or fill the form.

## Root cause

Each preview has its own host, `<label>.vercel.run`. `vercel.run` is on the [Public Suffix List](https://publicsuffix.org/list/public_suffix_list.dat) (checked 2026-12-22), so browsers treat each preview as a separate site. Password managers group logins by site, so a login saved on one preview is not offered on the next.

No change to the previewed app, such as `autocomplete` attributes, can fix this. Previews need to share a domain that is not a public suffix.

Sign-in pages hosted elsewhere, such as Clerk's hosted page or Google, are not affected. Their domain does not change between previews.

## Options

| Option                                                    | Result               | Reason                                                                                                                      |
| --------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Eva fills the form from saved env vars                    | Built, then reverted | It worked on test forms, but the requirement is a browser suggestion with nothing stored in Eva                             |
| Custom domain on Vercel Sandbox                           | Not possible         | The SDK (3.0.0) has no option for it. Vercel assigns the hosts                                                              |
| DNS record (CNAME) to `vercel.run`                        | Does not work        | See below                                                                                                                   |
| Vercel wildcard domain with rewrites                      | Not chosen           | We found no evidence that rewrites carry WebSockets, which previews need for Convex sync, hot reload and the remote desktop |
| Vercel rewrites, with sockets sent direct to `vercel.run` | Not chosen           | Needs more injected code and a separate way to authorise the sockets                                                        |
| Self-hosted proxy, such as Caddy                          | Not chosen           | Would work, but adds a server to run                                                                                        |
| Bitwarden or similar, with a custom URL match rule        | Not chosen           | Needs no code, but does not help Chrome's built-in manager                                                                  |
| Cloudflare Worker on our own domain                       | Chosen               | Carries HTTP and WebSockets, with no server to run                                                                          |

### Why DNS alone fails

DNS only tells the browser which server to connect to. The browser still asks for our hostname, and Vercel's edge only serves sandboxes under their `vercel.run` names.

We tested this on 2026-11-27 by sending our own hostname to a sandbox's edge IP. The connection failed and no certificate was returned. The same sandbox answered under its `vercel.run` name.

Something must accept the request under our name and make a new one under the `vercel.run` name. The Worker does this.

## Design

```
Browser → <label>-<sig>.<domain> → Cloudflare Worker → <label>.vercel.run → in-sandbox auth proxy → app
```

| Part            | File                                               | Role                                                                                                            |
| --------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Worker          | `apps/preview-proxy/src/worker.ts`                 | Checks the host, forwards the request, returns WebSockets unchanged, keeps same-sandbox redirects on our domain |
| Host signing    | `packages/shared/src/previewHost.ts`               | Creates and checks signed hosts. Convex and the Worker both import it                                           |
| Convex config   | `packages/backend/convex/previewProxyDomain.ts`    | `toPublicPreviewUrl` and `isPreviewReturnHost`                                                                  |
| Preview URL     | `getPreviewUrl` in `_sandbox_runtime/execution.ts` | Returns the URL on our domain when configured                                                                   |
| Sign-in handoff | `mintPreviewGrant` in `previewGrant.ts`            | Checks the return URL and adds the grant                                                                        |

### Decisions

- Hosts are signed. `<sig>` is 16 hex characters of an HMAC-SHA256 over the label. Without it, anyone could serve their own Vercel sandbox on our domain, where the browser would offer the saved password.
- The return URL check moved from the web route to Convex. Only the backend has the secret needed to check a signed host.
- Previews fall back to `vercel.run` when the env vars are unset, or when the signed label is longer than the 63 characters DNS allows.
- The in-sandbox proxy did not change. It already makes `vercel.run` redirects path-only.
- The Worker has no `package.json`. This keeps it out of the pnpm workspace and the lockfile.

## Tests

| Check                                                                | Result                                            |
| -------------------------------------------------------------------- | ------------------------------------------------- |
| Signing, Convex and Worker unit tests (`previewProxyDomain.test.ts`) | 8 passed, 2026-10-02                              |
| Signed host through the Worker in local `workerd` to a live sandbox  | Reached the sandbox and returned its sign-in page |
| Forged host                                                          | 404, with no request sent to the sandbox          |
| WebSocket through the same forwarding code                           | Echoed a message from a public test server        |
| WebSocket to a real sandbox, signed in                               | Not tested                                        |
| Password suggested on a second preview                               | Not tested                                        |

## Set-up

1. Choose a domain. It can be bought on Vercel, but its nameservers must point to Cloudflare.
2. Add it to Cloudflare as a zone, with a proxied wildcard record (`*` to a placeholder such as `AAAA 100::`).
3. Replace `preview-domain.example` in `apps/preview-proxy/wrangler.toml` (three places).
4. From `apps/preview-proxy`, run `npx wrangler deploy`, then `npx wrangler secret put PREVIEW_PROXY_SECRET`.
5. Deploy the web app and Convex together. The arguments and return value of `mintPreviewGrant` changed.
6. Set `PREVIEW_PROXY_DOMAIN` and `PREVIEW_PROXY_SECRET` in Convex, with the same values as the Worker.
7. Save a login on one preview, open a second preview, and check that the browser suggests it. Check both the Preview tab and a new browser tab.

To turn it off, unset the two Convex env vars. New preview links then use `vercel.run` again.

## Risks and open questions

- Domain: not chosen. The code assumes a dedicated domain with previews directly under it. A subdomain of `carepulse.co.uk` would put previews on the same site as the real CarePulse apps, so the browser could suggest those logins on previews.
- Form origin checks: the app sees a `vercel.run` host while the browser sends our domain as the origin. Frameworks that compare the two, such as Next.js Server Actions, may reject the form. Test this on the Next.js apps.
- Shared site: previews on one domain are no longer separate sites to the browser. The in-sandbox proxy strips `Domain=` from cookies the app's server sets, which limits sharing between previews.
- Secret rotation: a new secret breaks open preview links until the preview is reopened from Eva.
- Cost: each preview request also counts as a Worker request. Check Cloudflare's current limits and prices before launch.
