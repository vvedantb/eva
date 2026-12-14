# Paper connector

- Settings → Connections (web and phone) has a Paper row beside Linear and Figma. Connect signs in to Paper; agents in every sandbox then get Paper's remote MCP (`https://mcp.paper.design`) as the `paper` server.
- Paper uses standard MCP OAuth with a client ID metadata document: Eva serves `/api/connectors/oauth/client-metadata.json` on the Convex site and uses that URL as its client id. No Paper app keys to set. It needs `CONVEX_SITE_URL` on HTTPS, so local Convex shows Paper as not configured.
- Connector settings (URLs, scopes, env names, client kind) now live in one `CONNECTORS` table in `_connectors/providers.ts`; the `linear ? … : …` branches are gone. Public clients send no secret on token, refresh and revoke.
- `paper` is now a reserved name in `.eva/mcp.json`.
