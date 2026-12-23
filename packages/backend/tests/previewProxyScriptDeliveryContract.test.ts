import { gzipSync, gunzipSync } from "node:zlib";
import { describe, expect, test } from "bun:test";
import {
  extractFunctionSource,
  previewProxySource,
} from "./_helpers/previewProxySource";

const launchProxySource = extractFunctionSource("async function launchProxy(");

describe("preview proxy script delivery", () => {
  test("uploads gzip via the file API and unpacks before starting Node", async () => {
    const script = "console.log('preview');".repeat(10_000);
    const calls: string[] = [];
    const launch = new Function(
      "buildPreviewProxyScript", "writeSandboxFile", "gzipSync", "execHandle", "HEALTH_PATH", "SCRIPT_VERSION", "stopProxyCommand",
      new Bun.Transpiler({ loader: "ts" }).transformSync(launchProxySource) + "\nreturn launchProxy;",
    )(
      () => script,
      (_sandbox: object, path: string, data: Uint8Array) => {
        expect(gunzipSync(data).toString()).toBe(script);
        expect(data.byteLength).toBeLessThan(script.length);
        calls.push(path);
      },
      gzipSync,
      (_sandbox: object, command: string) => calls.push(command),
      "/health", "test", () => "",
    );
    await launch({ execDetached: (cmd: string) => calls.push(cmd) }, 3000, 9000, {});
    expect(calls[0]).toBe("/tmp/eva-preview-proxy-3000.mjs.gz");
    expect(calls[1]).toContain("gzip -dc '" + calls[0] + "'");
    expect(calls[2]).toContain("node '/tmp/eva-preview-proxy-3000.mjs'");
  });

  test("never embeds the script in an exec command", () => {
    expect(launchProxySource).not.toContain("<<");
    expect(launchProxySource).not.toMatch(/command\s*=\s*\[[^\]]*\bscript\b/s);
  });

  test("html2canvas is only inlined into the script, never a shell command", () => {
    expect(previewProxySource).toContain("PREVIEW_HTML2CANVAS_SCRIPT");
    expect(launchProxySource).not.toContain("PREVIEW_HTML2CANVAS_SCRIPT");
  });
});
