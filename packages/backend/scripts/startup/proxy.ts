import { generateKeyPairSync } from "node:crypto";
import { mock } from "bun:test";

mock.module("../../convex/_sandbox_runtime/vercelAppPorts", () => ({ VERCEL_PREVIEW_PROXY_PORT: 3000 }));
mock.module("../../convex/_sandbox_runtime/helpers", () => ({ execHandle: () => { throw new Error("Unexpected sandbox access"); } }));
const { buildPreviewProxyScript } = await import("../../convex/_sandbox_runtime/previewProxy");

const script = buildPreviewProxyScript({
  publicKeyJwk: generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" }),
  sandboxId: "fixture",
  repoId: "fixture",
  webAppUrl: process.argv[2],
  inject: true,
  sessionSecret: "",
});
if (!script.includes('"0.0.0.0"')) throw new Error("Missing proxy bind address");
process.stdout.write(script.replaceAll('"0.0.0.0"', '"127.0.0.1"'));
