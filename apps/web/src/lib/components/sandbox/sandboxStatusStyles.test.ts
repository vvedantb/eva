import { describe, expect, it } from "bun:test";
import {
  sandboxDisplayStatus,
  type SandboxStatus,
} from "./sandboxStatusStyles";

describe("sandboxDisplayStatus", () => {
  it("reports error only when a closed session carries a failure", () => {
    expect(
      sandboxDisplayStatus({ status: "closed", sandboxError: "No capacity" }),
    ).toBe("error");
    expect(sandboxDisplayStatus({ status: "closed" })).toBe("closed");
    expect(sandboxDisplayStatus({ status: "closed", sandboxError: "" })).toBe(
      "closed",
    );
  });

  it("never overrides a live status with a stale failure", () => {
    const live: SandboxStatus[] = ["active", "starting", "stopping"];
    for (const status of live) {
      expect(sandboxDisplayStatus({ status, sandboxError: "No capacity" })).toBe(
        status,
      );
    }
  });
});
