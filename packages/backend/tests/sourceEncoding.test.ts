import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "bun:test";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

const TEXT_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".css",
  ".html",
  ".yml",
  ".yaml",
  ".sh",
  ".toml",
];

// oxlint-disable-next-line no-control-regex -- this test hunts control bytes.
const CONTROL_BYTES = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

const paths = trackedTextFiles();

describe("tracked source files are plain text", () => {
  test("no source file contains a control byte", async () => {
    const offenders: string[] = [];
    const pending = paths.values();
    async function scan() {
      for (const path of pending) {
        const text = await readFile(join(repoRoot, path), "latin1");
        const found = new Set(text.match(CONTROL_BYTES));
        if (found.size > 0) {
          const codes = [...found]
            .map(
              (char) => `0x${char.charCodeAt(0).toString(16).padStart(2, "0")}`,
            )
            .join(", ");
          offenders.push(`${path}: ${codes}`);
        }
      }
    }
    await Promise.all(Array.from({ length: 32 }, scan));
    expect(
      offenders,
      "delete the control bytes — they are never intentional",
    ).toEqual([]);
  });

  test("the scan actually sees the repo", () => {
    expect(paths.length).toBeGreaterThan(500);
  });
});

function trackedTextFiles(): string[] {
  const listed = execFileSync("git", ["ls-files", "-z"], {
    cwd: repoRoot,
    maxBuffer: 1 << 28,
    encoding: "utf8",
  });
  return listed
    .split("\0")
    .filter(Boolean)
    .filter((path) => TEXT_EXTENSIONS.some((ext) => path.endsWith(ext)));
}
