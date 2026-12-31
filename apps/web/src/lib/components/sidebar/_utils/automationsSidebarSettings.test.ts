import { describe, expect, test } from "bun:test";
import {
  AUTOMATION_SORT_ORDERS,
  isAutomationSortOrder,
} from "./automationsSidebarSettings";

describe("automation sort order guard", () => {
  test.each([...AUTOMATION_SORT_ORDERS])("accepts %s", (value) => {
    expect(isAutomationSortOrder(value)).toBe(true);
  });

  test.each(["manual", "Created_at"])(
    "rejects %s so a stale persisted value falls back",
    (value) => {
      expect(isAutomationSortOrder(value)).toBe(false);
    },
  );
});
