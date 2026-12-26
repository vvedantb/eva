import { describe, expect, test } from "bun:test";
import { appLeafName, repoDisplayLabel } from "./repoTile";

const cases: Array<[string, string | undefined, string]> = [
  ["no root directory", undefined, "v"],
  ["empty root directory", "", "v"],
  ["whitespace root directory", "   ", "v"],
  ["split app", "apps/vmem", "vmem"],
  ["hyphenated app", "apps/ui-gallery", "ui-gallery"],
  ["nested path", "packages/foo/bar", "bar"],
  ["trailing slash", "apps/vmem/", "vmem"],
];

describe("appLeafName", () => {
  test.each(cases)("%s", (_, rootDirectory, expected) => {
    expect(appLeafName({ name: "v", rootDirectory })).toBe(expected);
  });
});

describe("repoDisplayLabel", () => {
  test.each(cases)("%s", (_, rootDirectory, expected) => {
    expect(repoDisplayLabel({ name: "v", rootDirectory })).toBe(expected);
  });

  test("custom label wins over the app folder", () => {
    expect(repoDisplayLabel({ label: "Bee", name: "v", rootDirectory: "apps/bee" })).toBe("Bee");
  });

  test("whitespace-only label falls through to the app folder", () => {
    expect(repoDisplayLabel({ label: "  ", name: "v", rootDirectory: "apps/bee" })).toBe("bee");
  });
});
