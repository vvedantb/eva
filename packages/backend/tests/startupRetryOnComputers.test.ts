import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { startupLinesWithRetry } from "../convex/_sandbox_runtime/helpers";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "startup-retry-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function prepare(database: string): { log: string; starts: number } {
  writeFileSync(join(dir, "bg-cmd-0.sh"), `echo start >> ${dir}/starts\n${database}\n`);
  writeFileSync(join(dir, "bg-0.exit"), "1\n");
  writeFileSync(join(dir, "bg-0.log"), "database start failed\n");
  const command = `for i in $(seq 1 50); do grep -q "database ready" /tmp/bg-0.log && exit 0; grep -q "start failed" /tmp/bg-0.log && exit 1; sleep 0.1; done; exit 1`;
  const lines = startupLinesWithRetry({
    step: "startup-post-0",
    command,
    daemons: [0],
    pauseSeconds: 0.2,
  });
  const script = [...lines, 'echo "NEXT-STEP"'].join("\n").replaceAll("/tmp/", `${dir}/`);
  const { stdout } = Bun.spawnSync(["bash", "-c", script]);
  const starts = Bun.spawnSync(["bash", "-c", `cat ${dir}/starts | wc -l`]).stdout.toString();
  return { log: stdout.toString(), starts: Number(starts) };
}

describe("a startup command that fails while a computer prepares an app", () => {
  test("passes after the database that ended starts again", () => {
    const { log, starts } = prepare('echo "database ready"; sleep 1');
    expect(starts).toBe(1);
    expect(log).toContain("startup-post-0: attempt 1 failed");
    expect(log).not.toContain("SEEDRUN-WARN");
    expect(log).toContain("NEXT-STEP");
  });

  test("leaves a warning after three tries, and the preparation goes on", () => {
    const { log, starts } = prepare('echo "database start failed"; exit 1');
    expect(starts).toBe(2);
    expect(log.match(/SEEDRUN-WARN:startup-post-0/g)).toHaveLength(1);
    expect(log).toContain("NEXT-STEP");
    expect(readFileSync(join(dir, "bg-0.exit"), "utf8").trim()).toBe("1");
  });
});
