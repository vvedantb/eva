import { expect, test } from "bun:test";
import { ACCENT_COLOR_KEYS } from "./themeTokens";
import { typingUsersFrom } from "./typingPresence";

test("the typing indicator keeps every accent", () => {
  for (const accentColor of ACCENT_COLOR_KEYS) {
    const members = [{ userId: "a", online: true, data: { isTyping: true, firstName: "Ada", accentColor } }];
    expect(typingUsersFrom(members, undefined)).toEqual([{ userId: "a", firstName: "Ada", accentColor }]);
  }
});
