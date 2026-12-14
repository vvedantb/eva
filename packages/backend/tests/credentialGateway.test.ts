import { describe, expect, test } from "bun:test";
import {
  gatewayManaged,
  gatewayPolicy,
  prepareGateway,
  withoutGatewaySecrets,
} from "../convex/_sandbox/credentialGateway";
import { SANDBOX_TAG } from "../convex/_sandbox/tags";
import { renderEvaEnvFile } from "../convex/_sandbox/vercelEnvFile";

const tags = { [SANDBOX_TAG.repoId]: "app" };
const env = {
  OPENAI_API_KEY: "secret-openai",
  ANTHROPIC_API_KEY: "secret-anthropic",
  AI_GATEWAY_API_KEY: "secret-vercel",
  VERCEL_TOKEN: "secret-management",
  EVA_DEPLOY_KEY: "secret-deploy",
  PORT: "3000",
};
const { gateway, sandboxEnvVars } = prepareGateway("app", env);

describe("sandbox credential gateway", () => {
  test("only inert placeholders reach the VM and linked repo files omit credentials", () => {
    expect(renderEvaEnvFile(sandboxEnvVars)).not.toContain("secret-");
    expect(sandboxEnvVars.PORT).toBe("3000");
    expect(sandboxEnvVars.VERCEL_TOKEN).toBeUndefined();
    expect(withoutGatewaySecrets(env)).toEqual({ PORT: "3000" });
    for (const key of Object.keys(env))
      expect(gatewayManaged(key)).toBe(key !== "PORT");
  });
  test("only exact POST routes with the provider's placeholder receive credentials", () => {
    for (const [host, key, header, prefix] of [
      ["api.openai.com", "OPENAI_API_KEY", "authorization", "Bearer "],
      ["api.anthropic.com", "ANTHROPIC_API_KEY", "x-api-key", ""],
      [
        "ai-gateway.vercel.sh",
        "AI_GATEWAY_API_KEY",
        "authorization",
        "Bearer ",
      ],
    ] as const) {
      expect(gateway.rules[host].length).toBeGreaterThan(0);
      for (const rule of gateway.rules[host]) {
        expect(rule.match?.method).toEqual(["POST"]);
        expect(rule.match?.path).toEqual({
          exact: expect.stringMatching(/^\/v[13]\//),
        });
        expect(rule.match?.headers).toEqual([
          {
            key: { exact: header },
            value: { exact: prefix + sandboxEnvVars[key] },
          },
        ]);
        expect(rule.transform).toEqual([
          { headers: { [header]: prefix + env[key] } },
        ]);
      }
    }
  });
  test("a sibling's deployment settings never grant access to its API keys", () => {
    const other = prepareGateway("other", {}, env);
    expect(other.gateway.rules).toEqual({});
    expect(other.sandboxEnvVars).toEqual({ PORT: "3000" });
    expect(() =>
      gatewayPolicy({ [SANDBOX_TAG.repoId]: "other" }, gateway),
    ).toThrow("mismatch");
    expect(() => gatewayPolicy(undefined, gateway)).toThrow("mismatch");
  });
  test("resume respects deny-all, existing domain restrictions and unrelated rules", () => {
    expect(gatewayPolicy(tags, gateway, "deny-all")).toBe("deny-all");
    const policy = gatewayPolicy(tags, gateway, {
      allow: ["api.openai.com"],
      subnets: { deny: ["10.0.0.0/8"] },
    });
    expect(JSON.stringify(policy)).toContain("secret-openai");
    expect(JSON.stringify(policy)).not.toContain("secret-anthropic");
    expect(JSON.stringify(policy)).toContain("10.0.0.0/8");
    expect(() =>
      gatewayPolicy(tags, gateway, {
        allow: {
          "example.org": [{ transform: [{ headers: { test: "external" } }] }],
        },
      }),
    ).toThrow("custom");
  });
  test("resume replaces rotated keys and clears removed credentials", () => {
    const old = gatewayPolicy(tags, gateway);
    const current = gatewayPolicy(
      tags,
      prepareGateway("app", { OPENAI_API_KEY: "rotated" }).gateway,
      old,
    );
    expect(JSON.stringify(current)).toContain("rotated");
    expect(JSON.stringify(current)).not.toContain("secret-");
    const cleared = gatewayPolicy(
      tags,
      prepareGateway("app", {}).gateway,
      current,
    );
    expect(JSON.stringify(cleared)).not.toContain("transform");
  });
  test("malformed credentials fail without including their value", () => {
    expect(() =>
      prepareGateway("app", { OPENAI_API_KEY: "bad\r\nsecret" }),
    ).toThrow(/^Invalid sandbox API credential: OPENAI_API_KEY$/);
  });
});
