import { describe, expect, test } from "bun:test";
import { getNotificationAppearance } from "./notification-config";

describe("getNotificationAppearance", () => {
  test("session_archived from a merge names the PR outcome", () => {
    const appearance = getNotificationAppearance({
      type: "session_archived",
      title: 'PR #664 merged — "Fix login"',
      message:
        "PR #664 was merged on GitHub (https://github.com/acme/app/pull/664). Mark the session done when you have finished with it.",
    });
    expect(appearance.label).toBe("PR Merged");
  });

  test("session_archived from a close without merge names the PR outcome", () => {
    const appearance = getNotificationAppearance({
      type: "session_archived",
      title: 'PR #664 closed — "Fix login"',
      message:
        "PR #664 was closed on GitHub without merging (https://github.com/acme/app/pull/664). Mark the session done when you have finished with it.",
    });
    expect(appearance.label).toBe("PR Closed");
  });

  test("session_archived without PR copy stays Archived", () => {
    const appearance = getNotificationAppearance({
      type: "session_archived",
      title: "Session archived",
    });
    expect(appearance.label).toBe("Archived");
  });
});
