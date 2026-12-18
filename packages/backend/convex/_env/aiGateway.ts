export const AI_GATEWAY_KEY_MISSING =
  "AI_GATEWAY_API_KEY is not set on this Convex deployment.";

export function readAiGatewayKey(): string | null {
  const key = process.env.AI_GATEWAY_API_KEY?.trim();
  return key ? key : null;
}
