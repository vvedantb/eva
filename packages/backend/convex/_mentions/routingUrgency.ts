export const MENTION_ROUTES = ["reply", "fyi", "none"] as const;

export type MentionRoute = (typeof MENTION_ROUTES)[number];

export type MentionUrgency = "low" | "normal" | "high";

export const MENTION_ROUTE_CRITERIA = (
  mentioned: string,
): Record<MentionRoute, string> => ({
  reply: `the author asks ${mentioned} a question or requests an action or decision from them`,
  fyi: `keeps ${mentioned} informed; no action is requested`,
  none: "incidental: credit, attribution or a passing reference",
});

export function urgencyFromRouting(choice: string): MentionUrgency {
  switch (choice) {
    case "reply":
      return "high";
    case "none":
      return "low";
    default:
      return "normal";
  }
}
