import { z } from "zod";
import { SANDBOX_TAG } from "./tags";

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/);
const settings = z.record(z.string(), z.array(domain));
const denied = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "169.254.0.0/16",
  "100.64.0.0/10",
];

export function sandboxNetworkPolicy(
  tags: Record<string, string> | undefined,
  config = process.env.EVA_SANDBOX_EGRESS,
) {
  if (!config) return undefined;
  const projects = settings.parse(JSON.parse(config));
  const repoId = tags?.[SANDBOX_TAG.repoId];
  const extra = repoId ? projects[repoId] : undefined;
  if (!extra && !projects["*"]) return undefined;
  const hosts = new Set([
    "github.com",
    "api.github.com",
    "codeload.github.com",
    "raw.githubusercontent.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "registry.npmjs.org",
    "registry.yarnpkg.com",
    "npm.pkg.github.com",
    "pypi.org",
    "files.pythonhosted.org",
    "nodejs.org",
    "bun.sh",
    "api.anthropic.com",
    "api.openai.com",
    "chatgpt.com",
    "ai-gateway.vercel.sh",
    ...(projects["*"] ?? []),
    ...(extra ?? []),
  ]);
  for (const url of [
    process.env.CONVEX_CLOUD_URL,
    process.env.CONVEX_SITE_URL,
  ]) {
    if (url) hosts.add(new URL(url).hostname);
  }
  return { allow: [...hosts].sort(), subnets: { deny: [...denied] } };
}

export function networkDrift(
  tags: Record<string, string> | undefined,
  actual:
    | {
        mode: string;
        allowedDomains?: string[];
        allowedCIDRs?: string[];
        deniedCIDRs?: string[];
      }
    | undefined,
  config = process.env.EVA_SANDBOX_EGRESS,
) {
  const expected = sandboxNetworkPolicy(tags, config);
  if (!expected) {
    if (actual?.mode === "allow-all" || actual?.allowedCIDRs?.length)
      return "policy";
    return "not-enforced";
  }
  if (actual?.mode !== "custom" || actual.allowedCIDRs?.length) return "policy";
  const domains = new Set(actual.allowedDomains);
  const blocked = new Set(actual.deniedCIDRs);
  if (
    domains.size !== expected.allow.length ||
    expected.allow.some((host) => !domains.has(host))
  ) {
    return "domains";
  }
  if (expected.subnets.deny.some((cidr) => !blocked.has(cidr)))
    return "subnets";
  return null;
}
