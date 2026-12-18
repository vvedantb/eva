export type ConnectorTokenSource = "oauth" | "env";

export interface PickedConnectorToken {
  token: string;
  source: ConnectorTokenSource;
}

export function pickConnectorToken(
  oauthToken: string | null | undefined,
  envToken: string | null | undefined,
): PickedConnectorToken | null {
  if (oauthToken) return { token: oauthToken, source: "oauth" };
  if (envToken) return { token: envToken, source: "env" };
  return null;
}
