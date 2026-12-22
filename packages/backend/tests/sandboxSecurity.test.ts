import { describe, expect, test } from "bun:test";
import {
  networkDrift,
  sandboxNetworkPolicy,
} from "../convex/_sandbox/networkPolicy";
import {
  RUNTIME_ENV,
  RUNTIME_ENV_LOADER,
} from "../convex/_sandbox/vercelEnvFile";
import { HELPER_CONFIG_PATH } from "../convex/_sandbox_runtime/gitCredentials";
import {
  PREVIEW_GRANT_TTL_SECONDS,
  PREVIEW_SESSION_TTL_SECONDS,
} from "../convex/previewGrantConfig";

const tags = { "eva.repoId": "example" };
const config = JSON.stringify({ example: ["api.example.org"] });

describe("sandbox security policy", () => {
  test("rollout is scoped to a repository and rejects wildcard destinations", () => {
    expect(sandboxNetworkPolicy({}, config)).toBeUndefined();
    expect(() => sandboxNetworkPolicy(tags, '{"*":["*"]}')).toThrow();
    expect(() => sandboxNetworkPolicy(tags, '{"*":["127.0.0.1"]}')).toThrow();
    const policy = sandboxNetworkPolicy(tags, config);
    expect(policy?.allow).toContain("api.example.org");
    expect(policy?.subnets.deny).toContain("169.254.0.0/16");
    expect(policy?.subnets.deny).toContain("10.0.0.0/8");
  });

  test("detects drift in domains, address rules and enforcement", () => {
    const policy = sandboxNetworkPolicy(tags, config);
    if (!policy) throw new Error("Missing policy");
    const actual = {
      mode: "custom",
      allowedDomains: policy.allow,
      deniedCIDRs: policy.subnets.deny,
    };
    expect(networkDrift(tags, actual, config)).toBeNull();
    expect(
      networkDrift(tags, { ...actual, allowedDomains: ["*"] }, config),
    ).toBe("domains");
    expect(networkDrift(tags, { ...actual, deniedCIDRs: [] }, config)).toBe(
      "subnets",
    );
    expect(
      networkDrift(tags, { ...actual, allowedCIDRs: ["0.0.0.0/0"] }, config),
    ).toBe("policy");
    expect(networkDrift(tags, undefined, config)).toBe("policy");
  });

  test("shell hook and helper use the memory-backed runtime directory", () => {
    expect(RUNTIME_ENV).toStartWith("/dev/shm/");
    expect(HELPER_CONFIG_PATH).toStartWith("/dev/shm/");
    expect(RUNTIME_ENV_LOADER).toContain(RUNTIME_ENV);
    expect(PREVIEW_GRANT_TTL_SECONDS).toBe(60);
    expect(PREVIEW_SESSION_TTL_SECONDS).toBe(3600);
  });
});
