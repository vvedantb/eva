import { describe, expect, test } from "bun:test";
import {
  MENTION_ROUTES,
  MENTION_ROUTE_CRITERIA,
  urgencyFromRouting,
} from "../convex/_mentions/routingUrgency";

describe("urgencyFromRouting", () => {

  test("an unrecognised route falls back to normal rather than silence", () => {
    expect(urgencyFromRouting("")).toBe("normal");
    expect(urgencyFromRouting("reply ")).toBe("normal");
    expect(urgencyFromRouting("something-else")).toBe("normal");
  });

  test("every route Jev is offered maps to an urgency", () => {
    expect(MENTION_ROUTES.map(urgencyFromRouting)).toEqual([
      "high",
      "low",
      "normal",
      "low",
    ]);
  });
});

describe("MENTION_ROUTE_CRITERIA", () => {

  test("names the mentioned person, so two mentions are judged separately", () => {
    const criteria = MENTION_ROUTE_CRITERIA("Ada");
    expect(criteria.reply).toContain("Ada");
    expect(criteria.fyi).toContain("Ada");
  });
});
