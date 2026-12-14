import { describe, expect, test } from "bun:test";
import { nextCronRunAt } from "./cronSchedule";
import { cronText, routineTriggerText } from "./projectRoutines";

describe("routineTriggerText", () => {
  test("reads common crons in plain words", () => {
    expect(cronText("0 9 * * 1-5")).toBe("Weekdays 09:00");
    expect(cronText("30 18 * * *")).toBe("Daily 18:30");
    expect(cronText("0 9 * * 1")).toBe("Mondays 09:00");
    expect(cronText("0 9 * * 0,6")).toBe("Weekends 09:00");
    expect(cronText("0 9 * * 1,3,5")).toBe("Mon, Wed, Fri 09:00");
    expect(cronText("0 8 1 * *")).toBe("Monthly on day 1, 08:00");
    expect(cronText("*/15 * * * *")).toBe("Every 15 minutes");
    expect(cronText("0 9 1-7 * 1")).toBe("Cron 0 9 1-7 * 1");
  });

  test("reads event triggers", () => {
    expect(routineTriggerText({ kind: "event", events: ["pr_merged"] })).toBe(
      "When a project PR merges",
    );
  });
});

describe("nextCronRunAt", () => {
  test("runs in the routine's time zone", () => {
    const after = Date.UTC(2026, 11, 10, 12, 0);
    expect(nextCronRunAt("0 9 * * *", "Europe/London", after)).toBe(
      Date.UTC(2026, 11, 11, 9, 0),
    );
    expect(nextCronRunAt("0 9 * * *", "America/New_York", after)).toBe(
      Date.UTC(2026, 11, 10, 14, 0),
    );
    expect(nextCronRunAt("0 9 * *", "UTC", after)).toBeNull();
  });
});
