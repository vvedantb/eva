import { describe, expect, it } from "bun:test";
import type { AutomationTrigger } from "@eva/backend";
import { repoEventTitle, withTriggerEvent } from "@eva/shared/automations";
import { automationTriggerOf, describeTrigger } from "./trigger";

describe("automation triggers", () => {
  it("treats rows without a trigger as scheduled", () => {
    expect(automationTriggerOf({})).toEqual({ kind: "cron" });
    expect(describeTrigger({ kind: "cron" })).toBeNull();
  });

  it("describes event triggers, naming the issue label", () => {
    expect(describeTrigger({ kind: "event", events: ["ci_failed"] })).toBe(
      "Runs when CI fails on an Eva PR",
    );
    expect(describeTrigger({ kind: "event", events: ["issue_labeled"] })).toBe(
      'Runs when an issue is labelled "eva"',
    );
    expect(
      describeTrigger({ kind: "event", events: ["issue_labeled"], label: "bug" }),
    ).toBe('Runs when an issue is labelled "bug"');
  });

  it("joins several events with or", () => {
    expect(
      describeTrigger({
        kind: "event",
        events: ["pr_opened", "pr_updated", "pr_merged"],
      }),
    ).toBe(
      "Runs when a PR is opened, a commit is pushed to a PR or a PR is merged",
    );
  });

  it("sentence-cases event labels", () => {
    expect(repoEventTitle("pr_merged")).toBe("A PR is merged");
  });

  it("keeps toggled events in the event list order", () => {
    const merged: Extract<AutomationTrigger, { kind: "event" }> = {
      kind: "event",
      events: ["pr_merged"],
    };
    expect(withTriggerEvent(merged, "pr_opened", true)).toEqual({
      kind: "event",
      events: ["pr_opened", "pr_merged"],
    });
    expect(withTriggerEvent(merged, "pr_merged", false)).toEqual({
      kind: "event",
      events: [],
    });
  });
});
