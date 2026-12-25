import { describe, expect, test } from "bun:test";
import { isEvaOwnedBranch } from "@eva/shared/branchPublish";

describe("every branch Eva publishes stays under the eva/ prefix", () => {
  test("branches Eva does not own are refused", () => {
    for (const name of [
      "main",
      "staging",
      "develop",
      "tests/doc-a",
      "evax/y",
    ]) {
      expect(isEvaOwnedBranch(name), name).toBe(false);
    }
  });
});
