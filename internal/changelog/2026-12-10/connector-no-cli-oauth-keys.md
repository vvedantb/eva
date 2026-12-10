# Connector OAuth tokens no longer enter the sandbox

- Sandboxes no longer get `LINEAR_API_KEY` or `FIGMA_API_KEY` from a Linear or Figma sign-in. Those tokens expired while the agent kept running.
- Agents reach Linear and Figma through the connector MCP gateway, which refreshes the token on every request.
- A key pasted into team or repo env vars still reaches the sandbox as before.
- New test: the launch env holds only `EVA_CONNECTOR_MCP` and no OAuth token.
