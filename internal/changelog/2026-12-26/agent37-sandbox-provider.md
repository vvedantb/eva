# Pick the sandbox provider per app: Vercel or Agent37

## Before

- Vercel Sandbox was the only provider.

## After

- Repository settings has "Sandbox provider", on web and phone. Vercel stays the default. Agent37 can be picked once `AGENT37_API_KEY` is on the app or its team.
- New sandboxes use the choice. Existing chats stay on the provider they started on, so both run side by side.
- A change cancels a running snapshot build and starts one on the new provider. Until the first one ends, sandboxes start from a clean clone.

## Research

- Agent37's stop keeps all files and a cold start takes about 1 s. Its sleep keeps processes, but any command wakes it, so Eva uses stop. Trial: `packages/backend/scripts/agent37-sandbox-spike/`.

## Decisions

- Sandbox and snapshot ids carry the provider (`agent37_...`; no prefix is Vercel), so no data moves and every old id keeps working.
- Terminal, desktop and git code is shared. `scripts/sandbox-contract/run.ts` checks a provider live and is the bar for the next one.
- An app keeps its last base snapshot for each provider, so switching back starts fast and sibling apps that share the snapshot are not affected.
- A sweep stops when one provider cannot list its sandboxes, so an outage never looks like a deleted sandbox.
- No choice per chat and no failover between providers.
- A provider key stays out of sandboxes until someone allows it there, whichever screen saves it.
- A sibling app that shares a snapshot config with an app on another provider keeps its last base snapshot, but only a manual build refreshes it.
