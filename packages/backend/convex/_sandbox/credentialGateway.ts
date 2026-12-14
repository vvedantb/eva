import type { NetworkPolicy, NetworkPolicyRule } from "@vercel/sandbox";
import { sandboxNetworkPolicy } from "./networkPolicy";
import { SANDBOX_TAG } from "./tags";

const services = [
  {
    key: "OPENAI_API_KEY",
    host: "api.openai.com",
    paths: [
      "/v1/responses",
      "/v1/chat/completions",
      "/v1/embeddings",
      "/v1/images/generations",
    ],
    header: "authorization",
    prefix: "Bearer ",
  },
  {
    key: "ANTHROPIC_API_KEY",
    host: "api.anthropic.com",
    paths: ["/v1/messages", "/v1/messages/count_tokens"],
    header: "x-api-key",
    prefix: "",
  },
  {
    key: "AI_GATEWAY_API_KEY",
    host: "ai-gateway.vercel.sh",
    paths: [
      "/v1/chat/completions",
      "/v1/responses",
      "/v1/embeddings",
      "/v1/messages",
      "/v3/ai/language-model",
      "/v3/ai/embedding-model",
    ],
    header: "authorization",
    prefix: "Bearer ",
  },
] as const;

export function gatewayManaged(key: string) {
  return (
    key === "VERCEL_TOKEN" ||
    key === "EVA_DEPLOY_KEY" ||
    services.some((s) => s.key === key)
  );
}

export function withoutGatewaySecrets(env: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(env).filter(([key]) => !gatewayManaged(key)),
  );
}

export type CredentialGateway = {
  repoId: string;
  rules: Record<string, NetworkPolicyRule[]>;
};

export function prepareGateway(
  repoId: string,
  env: Record<string, string>,
  defaults = env,
) {
  const sandboxEnvVars = withoutGatewaySecrets(defaults);
  const rules: CredentialGateway["rules"] = {};
  for (const { key, host, paths, header, prefix } of services) {
    const secret = env[key]?.trim();
    if (!secret) continue;
    if (/[\r\n]/.test(secret))
      throw new Error("Invalid sandbox API credential: " + key);
    const placeholder = "eva-gateway-" + key.toLowerCase();
    sandboxEnvVars[key] = placeholder;
    rules[host] = paths.map((path) => ({
      match: {
        method: ["POST"],
        path: { exact: path },
        headers: [
          { key: { exact: header }, value: { exact: prefix + placeholder } },
        ],
      },
      transform: [{ headers: { [header]: prefix + secret } }],
    }));
  }
  return { sandboxEnvVars, gateway: { repoId, rules } };
}

export function gatewayPolicy(
  tags: Record<string, string> | undefined,
  gateway: CredentialGateway | undefined,
  existing?: NetworkPolicy,
): NetworkPolicy | undefined {
  const baseline = sandboxNetworkPolicy(tags);
  if (existing === "deny-all") return existing;
  if (!gateway || (!existing && !Object.keys(gateway.rules).length))
    return baseline;
  const previous =
    existing && typeof existing === "object" ? existing : undefined;
  const prior = previous?.allow;
  const previousRules =
    prior && !Array.isArray(prior) ? Object.values(prior).flat() : [];
  const managed =
    previousRules.length > 0 &&
    previousRules.every((r) =>
      r.match?.headers?.some(
        (h) =>
          h.value &&
          "exact" in h.value &&
          h.value.exact?.includes("eva-gateway-"),
      ),
    );
  if (!Object.keys(gateway.rules).length && !managed)
    return previousRules.length ? undefined : baseline;
  if (tags?.[SANDBOX_TAG.repoId] !== gateway.repoId)
    throw new Error("Credential gateway repository mismatch");
  if (previousRules.length && !managed)
    throw new Error("Cannot replace a custom sandbox gateway");
  const allowed = Array.isArray(prior)
    ? prior
    : prior
      ? Object.keys(prior)
      : ["*"];
  const domains = baseline
    ? baseline.allow.filter(
        (host) => allowed.includes("*") || allowed.includes(host),
      )
    : allowed;
  if (!domains.length) return "deny-all";
  const allow: Record<string, NetworkPolicyRule[]> = Object.fromEntries(
    domains.map((domain) => [domain, []]),
  );
  for (const [host, rules] of Object.entries(gateway.rules)) {
    if (domains.includes(host) || domains.includes("*")) allow[host] = rules;
  }
  if (!baseline) return { allow, subnets: previous?.subnets };
  return {
    allow,
    subnets: {
      deny: [
        ...new Set([
          ...baseline.subnets.deny,
          ...(previous?.subnets?.deny ?? []),
        ]),
      ],
    },
  };
}
